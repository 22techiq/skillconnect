/**
 * SkillConnect by McOwino — Apps Script backend
 * Create a Google Sheet, set SCRIPT properties, paste this file, then run setup().
 * Required Script Properties:
 * GATEWAY_SECRET, SPREADSHEET_ID, INTASEND_SECRET_KEY, INTASEND_BASE_URL
 * Optional: PLATFORM_COMMISSION_RATE (default 0.10), ADMIN_EMAILS (comma-separated)
 */
const SHEETS = {
  Users:["user_id","name","email","password_hash","salt","role","status","created_at"],
  Sessions:["token_hash","user_id","expires_at","created_at"],
  Projects:["project_id","client_id","title","category","description","budget","currency","budget_type","delivery_days","status","created_at"],
  Proposals:["proposal_id","project_id","freelancer_id","message","amount","currency","delivery_days","status","created_at"],
  Contracts:["contract_id","project_id","client_id","freelancer_id","proposal_id","amount","currency","status","payment_id","delivery_status","created_at","completed_at"],
  Payments:["payment_id","contract_id","provider_ref","checkout_id","amount","currency","status","raw_event","created_at","updated_at"],
  Messages:["message_id","contract_id","sender_id","recipient_id","body","created_at"],
  Deliveries:["delivery_id","contract_id","freelancer_id","notes","file_url","status","created_at"],
  Reviews:["review_id","contract_id","reviewer_id","reviewee_id","rating","comment","created_at"],
  Withdrawals:["withdrawal_id","freelancer_id","amount","currency","destination","status","created_at","processed_at"],
  Notifications:["notification_id","user_id","title","body","read","created_at"],
  Disputes:["dispute_id","contract_id","raised_by","reason","details","status","resolution","created_at"],
  AuditLogs:["log_id","actor_id","action","entity_type","entity_id","metadata","created_at"]
};
function setup(){
  const p=PropertiesService.getScriptProperties(), id=p.getProperty("SPREADSHEET_ID");
  if(!id) throw new Error("Set SPREADSHEET_ID in Script Properties first.");
  const ss=SpreadsheetApp.openById(id);
  Object.keys(SHEETS).forEach(n=>{let sh=ss.getSheetByName(n)||ss.insertSheet(n);if(sh.getLastRow()===0)sh.appendRow(SHEETS[n]);});
  return "SkillConnect sheets ready.";
}
function doPost(e){
  try{
    const req=JSON.parse((e.postData&&e.postData.contents)||"{}");
    const props=PropertiesService.getScriptProperties();
    if(!safeEqual(req.gateway_secret||"",props.getProperty("GATEWAY_SECRET")||"")) return out({error:"Unauthorized gateway"});
    const result=route_(req);
    return out(result);
  }catch(err){return out({error:err.message||"Server error"});}
}
function doGet(){return out({service:"SkillConnect API",status:"online"});}
function route_(req){
  const a=req.action,p=req.payload||{};
  if(a==="register")return register_(p);
  if(a==="login")return login_(p);
  if(a==="projects/list")return listProjects_(p);
  if(a==="projects/get")return getProject_(p);
  if(a==="projects/create")return createProject_(req,p);
  if(a==="proposals/create")return createProposal_(req,p);
  if(a==="dashboard/get")return dashboard_(req);
  if(a==="payments/create")return createPayment_(req,p);
  if(a==="payments/webhook")return webhook_(req,p);
  if(a==="contracts/complete")return completeContract_(req,p);
  if(a==="withdrawals/create")return createWithdrawal_(req,p);
  if(a==="admin/overview")return adminOverview_(req);
  throw new Error("Unknown action");
}
function register_(p){
  const email=String(p.email||"").trim().toLowerCase(),name=String(p.name||"").trim(),role=p.role;
  if(!email||!email.includes("@")||name.length<2||!["client","freelancer"].includes(role)||String(p.password||"").length<10)throw new Error("Enter a valid name, email, role and password of at least 10 characters.");
  if(find_("Users","email",email))throw new Error("An account with this email already exists.");
  const salt=Utilities.getUuid()+Utilities.getUuid(),hash=hash_(p.password,salt),id=uuid_();
  append_("Users",{user_id:id,name,email,password_hash:hash,salt,role,status:"active",created_at:now_()});
  return createSession_(id,{user_id:id,name,email,role});
}
function login_(p){
  const email=String(p.email||"").trim().toLowerCase(),u=find_("Users","email",email);
  if(!u||!safeEqual(hash_(String(p.password||""),u.salt),u.password_hash))throw new Error("Email or password is incorrect.");
  if(u.status!=="active")throw new Error("This account is not active. Contact support.");
  return createSession_(u.user_id,{user_id:u.user_id,name:u.name,email:u.email,role:u.role});
}
function createSession_(id,user){
  const token=Utilities.getUuid().replace(/-/g,"")+Utilities.getUuid().replace(/-/g,""),expires=new Date(Date.now()+1000*60*60*24*7).toISOString();
  append_("Sessions",{token_hash:sha_(token),user_id:id,expires_at:expires,created_at:now_()});
  return {token,user};
}
function auth_(req){
  const token=String(req.token||"");if(!token)throw new Error("Please sign in.");
  const s=find_("Sessions","token_hash",sha_(token));
  if(!s||new Date(s.expires_at)<new Date())throw new Error("Session expired. Please sign in again.");
  const u=find_("Users","user_id",s.user_id);if(!u||u.status!=="active")throw new Error("Account unavailable.");
  return u;
}
function listProjects_(p){
  let rows=all_("Projects").filter(x=>x.status==="open");
  const q=String(p.query||"").toLowerCase(),cat=String(p.category||"");
  if(q)rows=rows.filter(x=>(x.title+" "+x.description+" "+x.category).toLowerCase().includes(q));
  if(cat)rows=rows.filter(x=>x.category===cat);
  rows.sort((a,b)=>b.created_at.localeCompare(a.created_at));
  return {projects:rows.slice(0,Math.min(50,Math.max(1,Number(p.limit)||12)))};
}
function getProject_(p){const x=find_("Projects","project_id",p.project_id);if(!x)throw new Error("Project not found.");return {project:x};}
function createProject_(req,p){
  const u=auth_(req);if(u.role!=="client")throw new Error("Only client accounts can publish projects.");
  if(String(p.title||"").trim().length<5||String(p.description||"").trim().length<25||Number(p.budget)<=0)throw new Error("Provide a clear title, description (at least 25 characters) and positive budget.");
  const x={project_id:uuid_(),client_id:u.user_id,title:String(p.title).trim(),category:String(p.category||"Other"),description:String(p.description).trim(),budget:Number(p.budget),currency:currency_(p.currency),budget_type:p.budget_type==="Hourly"?"Hourly":"Fixed",delivery_days:Math.max(1,Number(p.delivery_days)||7),status:"open",created_at:now_()};
  append_("Projects",x);audit_(u.user_id,"project.created","project",x.project_id,{});return {project:x};
}
function createProposal_(req,p){
  const u=auth_(req);if(u.role!=="freelancer")throw new Error("Only freelancers can submit proposals.");
  const project=find_("Projects","project_id",p.project_id);if(!project||project.status!=="open")throw new Error("This project is not accepting proposals.");
  if(String(p.message||"").trim().length<20||Number(p.amount)<=0)throw new Error("Write a proposal of at least 20 characters and enter a valid quote.");
  if(all_("Proposals").some(x=>x.project_id===project.project_id&&x.freelancer_id===u.user_id))throw new Error("You have already submitted a proposal.");
  const x={proposal_id:uuid_(),project_id:project.project_id,freelancer_id:u.user_id,message:String(p.message).trim(),amount:Number(p.amount),currency:currency_(p.currency),delivery_days:Math.max(1,Number(p.delivery_days)||1),status:"submitted",created_at:now_()};
  append_("Proposals",x);notify_(project.client_id,"New proposal received",u.name+" submitted a proposal for "+project.title);return {proposal:x};
}
function dashboard_(req){
  const u=auth_(req),projects=all_("Projects"),props=all_("Proposals"),contracts=all_("Contracts");
  return {user:{name:u.name,email:u.email,role:u.role},stats:{open_projects:projects.filter(x=>x.status==="open"&&(u.role==="admin"||x.client_id===u.user_id)).length,proposals:props.filter(x=>x.freelancer_id===u.user_id).length,earnings:contracts.filter(x=>x.freelancer_id===u.user_id&&x.status==="completed").reduce((s,x)=>s+Number(x.amount||0),0)}};
}
function createPayment_(req,p){
  const u=auth_(req),c=find_("Contracts","contract_id",p.contract_id);
  if(!c||c.client_id!==u.user_id||c.status!=="awaiting_payment")throw new Error("Contract is not available for payment.");
  const key=PropertiesService.getScriptProperties().getProperty("INTASEND_SECRET_KEY"),base=PropertiesService.getScriptProperties().getProperty("INTASEND_BASE_URL")||"https://api.intasend.com";
  if(!key)throw new Error("Payment gateway is not configured.");
  const payload={public_key:"",currency:c.currency,amount:Number(c.amount),email:u.email,phone_number:String(p.phone_number||""),api_ref:c.contract_id,comment:"SkillConnect project funding"};
  const r=UrlFetchApp.fetch(base.replace(/\/$/,"")+"/api/v1/payment/collection/",{method:"post",contentType:"application/json",headers:{Authorization:"Bearer "+key},payload:JSON.stringify(payload),muteHttpExceptions:true});
  const data=JSON.parse(r.getContentText()||"{}");if(r.getResponseCode()<200||r.getResponseCode()>=300)throw new Error(data.detail||data.message||"Could not initialize payment.");
  const id=uuid_();append_("Payments",{payment_id:id,contract_id:c.contract_id,provider_ref:data.invoice_id||data.id||"",checkout_id:data.checkout_id||"",amount:c.amount,currency:c.currency,status:"pending",raw_event:JSON.stringify(data),created_at:now_(),updated_at:now_()});
  return {payment:data,payment_record_id:id};
}
function webhook_(req,p){
  // Verify webhook signature using the current IntaSend webhook verification procedure
  // and a server-side signing secret before enabling production settlement.
  const event=p;const ref=event.api_ref||event.invoice?.api_ref||event.invoice_id||"";
  const pay=all_("Payments").find(x=>x.provider_ref===ref||x.contract_id===ref);
  if(!pay)throw new Error("Payment reference not found.");
  const status=String(event.state||event.status||"").toLowerCase();
  const paid=["complete","completed","success","successful"].includes(status);
  update_("Payments","payment_id",pay.payment_id,{status:paid?"paid":"failed",raw_event:JSON.stringify(event),updated_at:now_()});
  if(paid){const c=find_("Contracts","contract_id",pay.contract_id);if(c&&c.status==="awaiting_payment")update_("Contracts","contract_id",c.contract_id,{status:"in_progress",payment_id:pay.payment_id});}
  return {received:true};
}
function completeContract_(req,p){
  const u=auth_(req),c=find_("Contracts","contract_id",p.contract_id);if(!c||c.client_id!==u.user_id)throw new Error("Contract not found.");
  if(c.delivery_status!=="submitted")throw new Error("Freelancer delivery has not been submitted.");
  const rate=Number(PropertiesService.getScriptProperties().getProperty("PLATFORM_COMMISSION_RATE")||0.10),fee=Math.round(Number(c.amount)*rate*100)/100;
  update_("Contracts","contract_id",c.contract_id,{status:"completed",completed_at:now_(),platform_fee:fee,freelancer_net:Number(c.amount)-fee});
  notify_(c.freelancer_id,"Project approved","Your project was approved. Earnings are recorded subject to withdrawal review.");
  return {completed:true,platform_fee:fee,freelancer_net:Number(c.amount)-fee};
}
function createWithdrawal_(req,p){
  const u=auth_(req);if(u.role!=="freelancer")throw new Error("Freelancer account required.");
  const amount=Number(p.amount);if(amount<=0)throw new Error("Enter a valid withdrawal amount.");
  const available=all_("Contracts").filter(x=>x.freelancer_id===u.user_id&&x.status==="completed").reduce((s,x)=>s+Number(x.freelancer_net||0),0);
  const pending=all_("Withdrawals").filter(x=>x.freelancer_id===u.user_id&&["pending","approved"].includes(x.status)).reduce((s,x)=>s+Number(x.amount),0);
  if(amount>available-pending)throw new Error("Insufficient recorded available earnings.");
  const w={withdrawal_id:uuid_(),freelancer_id:u.user_id,amount,currency:currency_(p.currency),destination:String(p.destination||""),status:"pending",created_at:now_(),processed_at:""};
  append_("Withdrawals",w);return {withdrawal:w};
}
function adminOverview_(req){
  const u=auth_(req),admins=(PropertiesService.getScriptProperties().getProperty("ADMIN_EMAILS")||"").toLowerCase().split(",").map(x=>x.trim());
  if(!admins.includes(u.email.toLowerCase()))throw new Error("Administrator access required.");
  return {users:all_("Users").length,projects:all_("Projects").length,proposals:all_("Proposals").length,payments:all_("Payments").length,pending_withdrawals:all_("Withdrawals").filter(x=>x.status==="pending").length,disputes:all_("Disputes").filter(x=>x.status==="open").length};
}
function notify_(id,title,body){append_("Notifications",{notification_id:uuid_(),user_id:id,title,body,read:false,created_at:now_()});}
function audit_(actor,action,type,id,meta){append_("AuditLogs",{log_id:uuid_(),actor_id:actor,action,entity_type:type,entity_id:id,metadata:JSON.stringify(meta),created_at:now_()});}
function sheet_(n){const id=PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID");return SpreadsheetApp.openById(id).getSheetByName(n);}
function all_(n){const sh=sheet_(n),v=sh.getDataRange().getValues();if(v.length<2)return [];const h=v[0];return v.slice(1).filter(r=>r.some(x=>x!=="")).map(r=>Object.fromEntries(h.map((k,i)=>[k,r[i] instanceof Date?r[i].toISOString():r[i]])));}
function find_(n,k,val){return all_(n).find(x=>String(x[k])===String(val));}
function append_(n,obj){const sh=sheet_(n),h=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0];sh.appendRow(h.map(k=>obj[k]===undefined?"":obj[k]));}
function update_(n,k,val,patch){const sh=sheet_(n),v=sh.getDataRange().getValues(),h=v[0],ki=h.indexOf(k);for(let i=1;i<v.length;i++){if(String(v[i][ki])===String(val)){Object.keys(patch).forEach(x=>{const j=h.indexOf(x);if(j>=0)sh.getRange(i+1,j+1).setValue(patch[x]);});return;}}throw new Error("Record not found.");}
function hash_(p,s){return sha_(s+"|"+p);}
function sha_(s){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,String(s),Utilities.Charset.UTF_8).map(b=>(b+256).toString(16).slice(-2)).join("");}
function safeEqual(a,b){if(a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);return x===0;}
function uuid_(){return Utilities.getUuid();}
function now_(){return new Date().toISOString();}
function currency_(c){c=String(c||"USD").toUpperCase();return ["USD","KES","EUR","GBP","CAD","AUD","INR","ZAR","NGN","GHS","UGX","TZS"].includes(c)?c:"USD";}
function out(o){return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);}