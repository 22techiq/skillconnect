// IntaSend webhook receiver. Verify authenticity using the current provider-supported
// signature mechanism before enabling production settlement. Never trust browser redirects.
module.exports = async (req,res) => {
  if(req.method!=="POST") return res.status(405).json({error:"Method not allowed"});
  const url=process.env.APPS_SCRIPT_URL, secret=process.env.GATEWAY_SECRET;
  if(!url||!secret) return res.status(503).json({error:"Webhook is not configured"});
  try {
    const r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({action:"payments/webhook",payload:req.body||{},gateway_secret:secret,
        webhook_signature:req.headers["x-intasend-signature"]||""})});
    const d=await r.json(); return res.status(r.ok?200:400).json(d);
  } catch(e){return res.status(502).json({error:"Webhook processing failed"});}
};