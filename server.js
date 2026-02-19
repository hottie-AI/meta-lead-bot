const express = require('express');
const axios = require('axios');
const app = express();

app.use(express.json());

// ===== 환경변수에서 설정 읽기 (Railway에서 설정) =====
const VERIFY_TOKEN = process.env.VERIFY_TOKEN || 'meta_lead_verify_2024';
const PAGE_ACCESS_TOKEN = process.env.PAGE_ACCESS_TOKEN;
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID || '540889316';

// ===== 상태 확인용 =====
app.get('/', (req, res) => {
  res.send('✅ Meta Lead → Telegram Bot 서버 실행 중!');
});

// ===== Webhook 인증 (Meta가 GET으로 확인) =====
app.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === VERIFY_TOKEN) {
    console.log('✅ Webhook 인증 성공');
    res.status(200).send(challenge);
  } else {
    console.log('❌ Webhook 인증 실패');
    res.sendStatus(403);
  }
});

// ===== 리드 수신 (Meta가 POST로 전송) =====
app.post('/webhook', async (req, res) => {
  try {
    const body = req.body;
    console.log('📩 Webhook 수신:', JSON.stringify(body, null, 2));

    if (body.object === 'page') {
      for (const entry of body.entry) {
        for (const change of entry.changes) {
          if (change.field === 'leadgen') {
            const leadgenId = change.value.leadgen_id;
            const pageId = change.value.page_id;
            const formId = change.value.form_id;
            console.log(`📩 새 리드! ID: ${leadgenId}`);

            // Meta API에서 리드 상세 정보 가져오기
            const leadData = await getLeadDetails(leadgenId);

            // 텔레그램으로 전송
            await sendTelegram(leadData, leadgenId);
          }
        }
      }
    }

    res.status(200).send('OK');
  } catch (err) {
    console.error('❌ 에러:', err.message);
    res.status(200).send('OK'); // Meta에는 항상 200 응답
  }
});

// ===== 리드 상세 정보 조회 =====
async function getLeadDetails(leadgenId) {
  try {
    const url = `https://graph.facebook.com/v21.0/${leadgenId}`;
    const res = await axios.get(url, {
      params: { access_token: PAGE_ACCESS_TOKEN }
    });

    const fields = res.data.field_data || [];
    const data = {};
    for (const f of fields) {
      data[f.name] = f.values.join(', ');
    }
    data.created_time = res.data.created_time;
    return data;
  } catch (err) {
    console.error('❌ 리드 상세 조회 실패:', err.message);
    return { error: '리드 상세 정보를 가져올 수 없습니다.' };
  }
}

// ===== 텔레그램 전송 =====
async function sendTelegram(leadData, leadgenId) {
  try {
    let message = `🔔 새 리드 접수!\n`;
    message += `━━━━━━━━━━━━━━━\n`;

    if (leadData.error) {
      message += `⚠️ ${leadData.error}\n`;
      message += `Lead ID: ${leadgenId}\n`;
    } else {
      for (const [key, value] of Object.entries(leadData)) {
        const label = translateField(key);
        message += `📌 ${label}: ${value}\n`;
      }
    }

    message += `━━━━━━━━━━━━━━━`;

    await axios.post(
      `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`,
      {
        chat_id: TELEGRAM_CHAT_ID,
        text: message,
      }
    );

    console.log('✅ 텔레그램 전송 완료');
  } catch (err) {
    console.error('❌ 텔레그램 전송 실패:', err.message);
  }
}

// ===== 필드명 한글 변환 =====
function translateField(field) {
  const map = {
    'full_name': '이름',
    'email': '이메일',
    'phone_number': '전화번호',
    'city': '도시',
    'state': '지역',
    'zip_code': '우편번호',
    'job_title': '직업',
    'company_name': '회사',
    'created_time': '접수시간',
  };
  return map[field] || field;
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 서버 실행 중: 포트 ${PORT}`);
});
