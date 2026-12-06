/**
 * 私房账本 · 共享房间 Durable Object Worker
 *
 * 一个 roomHash 对应一个 SharedRoom 实例；Pages 的 /api/shared 通过
 * SHARED_ROOMS 绑定把 pull / push / seed 请求转进来。
 *
 * 服务端只保存端到端加密后的信封，仍然看不到账本明文。
 */
const MAX_BYTES = 512 * 1024;

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

function validEnvelope(obj) {
  return !!obj && obj.v === 1 && typeof obj.salt === 'string' && typeof obj.iv === 'string' && typeof obj.ct === 'string';
}

function nextStamp(prev) {
  let stamp = Date.now();
  if (prev && prev.updatedAt) {
    const prevMs = Date.parse(prev.updatedAt);
    if (Number.isFinite(prevMs) && stamp <= prevMs) stamp = prevMs + 1;
  }
  return new Date(stamp).toISOString();
}

export class SharedRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }

  async read() {
    const value = await this.ctx.storage.get('room');
    if (!value) return null;
    try {
      const parsed = typeof value === 'string' ? JSON.parse(value) : value;
      return validEnvelope(parsed) ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  async fetch(request) {
    if (request.method !== 'POST') {
      return json({ error: 'METHOD_NOT_ALLOWED', message: '请使用 POST 请求。' }, 405);
    }
    const raw = await request.text();
    if (!raw || raw.length > MAX_BYTES) {
      return json({ error: 'PAYLOAD_TOO_LARGE', message: '共享账本数据超过 512 KB 上限。' }, 413);
    }
    let body;
    try {
      body = JSON.parse(raw);
    } catch (e) {
      return json({ error: 'INVALID_JSON', message: '请求体格式错误。' }, 400);
    }

    const action = String(body.action || '').trim();

    if (action === 'pull') {
      const current = await this.read();
      if (!current) return json({ ok: true, empty: true, envelope: null }, 200);
      return json({ ok: true, empty: false, envelope: current }, 200);
    }

    if (action === 'push') {
      const envObj = body.envelope;
      if (!validEnvelope(envObj)) {
        return json({ error: 'BAD_ENVELOPE', message: '加密信封格式不正确。' }, 400);
      }

      const prev = await this.read();
      const base = String(body.baseUpdatedAt || '').trim();
      if (prev && base && prev.updatedAt && base !== prev.updatedAt) {
        return json({
          error: 'CONFLICT',
          message: '共享账本已被对方更新，请先同步合并。',
          updatedAt: prev.updatedAt
        }, 409);
      }

      const stored = JSON.stringify({
        v: 1,
        salt: envObj.salt,
        iv: envObj.iv,
        ct: envObj.ct,
        updatedAt: nextStamp(prev)
      });
      await this.ctx.storage.put('room', stored);
      return json({ ok: true, updatedAt: JSON.parse(stored).updatedAt, bytes: stored.length }, 200);
    }

    if (action === 'seed') {
      const current = await this.read();
      if (current) return json({ ok: true, seeded: false, updatedAt: current.updatedAt || '' }, 200);
      const envObj = body.envelope;
      if (!validEnvelope(envObj)) {
        return json({ error: 'BAD_ENVELOPE', message: '旧共享数据格式不正确。' }, 400);
      }
      const updatedAt = String(body.updatedAt || envObj.updatedAt || '').trim() || nextStamp(null);
      const stored = JSON.stringify({
        v: 1,
        salt: envObj.salt,
        iv: envObj.iv,
        ct: envObj.ct,
        updatedAt
      });
      await this.ctx.storage.put('room', stored);
      return json({ ok: true, seeded: true, updatedAt }, 200);
    }

    return json({ error: 'UNKNOWN_ACTION', message: '不支持的共享操作。' }, 400);
  }
}

export default {
  async fetch() {
    // Durable Objects 不直接接收公网请求；所有流量都从 Pages 的 SHARED_ROOMS 绑定进入。
    return new Response('Not Found', { status: 404 });
  }
};
