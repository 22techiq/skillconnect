// Vercel serverless API gateway. Configure environment variables in Vercel.
const APPS_SCRIPT_URL = process.env.APPS_SCRIPT_URL;
const GATEWAY_SECRET = process.env.GATEWAY_SECRET;
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "*";
module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", ALLOWED_ORIGIN);
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Gateway-Key, X-IntaSend-Signature");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({error:"Method not allowed"});
  if (!APPS_SCRIPT_URL || !GATEWAY_SECRET) return res.status(503).json({error:"Gateway is not configured"});
  const action = String(req.query.action || "").replace(/[^a-zA-Z0-9_/-]/g,"");
  const body = req.body || {};
  try {
    const upstream = await fetch(APPS_SCRIPT_URL, {
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({action, payload:body, token:(req.headers.authorization||"").replace(/^Bearer\s+/i,""), gateway_secret:GATEWAY_SECRET, webhook_signature:req.headers["x-intasend-signature"]||""})
    });
    const data = await upstream.json();
    return res.status(upstream.ok && !data.error ? 200 : (data.statusCode||400)).json(data);
  } catch (e) {
    return res.status(502).json({error:"Backend temporarily unavailable"});
  }
};