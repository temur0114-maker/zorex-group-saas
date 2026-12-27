const express=require('express');
const {getAll,getOne}=require('../db');
const {authenticate}=require('../middleware/auth');
const router=express.Router();
router.get('/overview',authenticate,(req,res)=>{
  const admin=req.user.role==='Admin';
  const months=req.query.range==='12m'?12:6;
  const cutoff=new Date();cutoff.setUTCDate(1);cutoff.setUTCMonth(cutoff.getUTCMonth()-months+1);
  const where=admin?'':' WHERE user_id=?';
  const params=admin?[]:[req.user.id];
  const invoices=getAll('SELECT date,amount FROM invoices'+where,params);
  const totals=Array.from({length:months},(_,i)=>{const d=new Date(cutoff);d.setUTCMonth(d.getUTCMonth()+i);const month=d.toISOString().slice(0,7);return {month,amount:invoices.filter(v=>v.date.slice(0,7)===month).reduce((n,v)=>n+v.amount,0)}});
  res.json({revenue:totals,plans:admin?getAll("SELECT plan,COUNT(*) AS count FROM users WHERE status='Active' GROUP BY plan"):[{plan:req.user.plan,count:1}],events:admin?getAll('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 20'):[],accounts:admin?getOne('SELECT COUNT(*) AS count FROM users').count:1,paid:invoices.reduce((n,v)=>n+v.amount,0),plan:req.user.plan});
});
module.exports=router;
