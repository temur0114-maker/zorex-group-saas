const express=require('express');
const bcrypt=require('bcryptjs');
const {randomUUID}=require('crypto');
const {getOne,getAll,runQuery,sanitizeUser,logAuditEvent}=require('../db');
const {authenticate,requireAdmin}=require('../middleware/auth');
const router=express.Router();
router.use(authenticate,requireAdmin);
router.get('/users',(req,res)=>res.json({users:getAll('SELECT * FROM users ORDER BY created_at DESC').map(sanitizeUser)}));
router.post('/users',(req,res)=>save(req,res));
router.put('/users/:id',(req,res)=>save(req,res,req.params.id));
function save(req,res,id){
  const {name,email,company,role,plan,status,password}=req.body||{};
  if(![name,email,company].every(v=>typeof v==='string'&&v.trim().length>0&&v.length<=254)|| !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)|| !['Admin','User'].includes(role)||!['Starter','Growth','Enterprise'].includes(plan)||!['Active','Suspended'].includes(status))return res.status(400).json({error:'Invalid user details.'});
  if(id===req.user.id && (role!=='Admin'||status!=='Active'))return res.status(400).json({error:'Cannot suspend or demote your own admin account.'});
  const old=id&&getOne('SELECT * FROM users WHERE id=?',[id]);
  if(id&&!old)return res.status(404).json({error:'User not found.'});
  const duplicate=getOne('SELECT id FROM users WHERE email=?',[email.trim().toLowerCase()]);
  if(duplicate&&duplicate.id!==id)return res.status(409).json({error:'Email already registered.'});
  if(!id && (typeof password!=='string'||password.length<12||Buffer.byteLength(password)>72))return res.status(400).json({error:'Initial password must have at least 12 characters.'});
  if(id)runQuery('UPDATE users SET name=?,email=?,company=?,role=?,plan=?,status=? WHERE id=?',[name.trim(),email.trim().toLowerCase(),company.trim(),role,plan,status,id]);
  else {id=randomUUID();runQuery('INSERT INTO users (id,name,email,company,role,plan,status,password_hash,created_at) VALUES (?,?,?,?,?,?,?,?,?)',[id,name.trim(),email.trim().toLowerCase(),company.trim(),role,plan,status,bcrypt.hashSync(password,12),new Date().toISOString()]);}
  logAuditEvent({event:'Account provisioned / updated',organization:company,tier:plan,status:'Success'});
  res.json({user:sanitizeUser(getOne('SELECT * FROM users WHERE id=?',[id]))});
}
module.exports=router;
