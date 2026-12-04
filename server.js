// Cầu nối: TikTok Live  ->  WebSocket  ->  index.html
// Chạy: npm install && npm start   (cổng mặc định 8787)
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const lib = require('tiktok-live-connector');

// Hỗ trợ cả bản 1.x (WebcastPushConnection) và 2.x (TikTokLiveConnection)
const Conn = lib.WebcastPushConnection || lib.TikTokLiveConnection;
const PORT = process.env.PORT || 8787;
// Phục vụ luôn trang game, nên mở link server là thấy game
const httpServer = http.createServer((req, res) => {
  fs.readFile(path.join(__dirname, 'index.html'), (err, data) => {
    if (err) { res.writeHead(500); return res.end('Thiếu index.html'); }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(data);
  });
});
const wss = new WebSocketServer({ server: httpServer });
httpServer.listen(PORT, () => console.log('Chạy tại http://localhost:' + PORT));

wss.on('connection', (ws) => {
  let conn = null;
  const send = (o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
  const status = (text, ok = false) => send({ type: 'status', text, ok });
  const stop = () => { if (conn) { try { conn.disconnect(); } catch {} conn = null; } };

  ws.on('message', async (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.cmd !== 'connect') return;

    stop();
    const username = String(m.username || '').replace(/^@/, '').trim();
    if (!username) return status('Thiếu username.');

    conn = new Conn(username);

    conn.on('chat', (d) => send({
      type: 'chat',
      user: d.uniqueId ?? d.user?.uniqueId,
      nickname: d.nickname ?? d.user?.nickname,
      text: d.comment ?? d.content ?? ''
    }));

    conn.on('gift', (d) => {
      const gType = d.giftType ?? d.giftDetails?.giftType;
      if (gType === 1 && d.repeatEnd === false) return; // quà combo: chỉ tính khi kết thúc chuỗi
      const count = d.repeatCount || 1;
      const each = d.diamondCount ?? d.giftDetails?.diamondCount ?? 1;
      send({
        type: 'gift',
        user: d.uniqueId ?? d.user?.uniqueId,
        nickname: d.nickname ?? d.user?.nickname,
        giftName: d.giftName ?? d.giftDetails?.giftName ?? 'Quà',
        diamonds: each * count,
        count
      });
    });

    conn.on('like', (d) => send({
      type: 'like',
      user: d.uniqueId ?? d.user?.uniqueId,
      nickname: d.nickname ?? d.user?.nickname,
      count: d.likeCount ?? 1
    }));

    conn.on('streamEnd', () => status('Live đã kết thúc.'));
    conn.on('disconnected', () => status('Mất kết nối tới TikTok.'));

    try {
      status('Đang nối tới live của @' + username + '…');
      await conn.connect();
      status('Đã nối live @' + username + '. Đang nhận bình luận và quà.', true);
    } catch (e) {
      status('Lỗi: ' + (e.message || e) + ' (kênh có đang live không?)');
      stop();
    }
  });

  ws.on('close', stop);
});
