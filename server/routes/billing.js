const express=require('express');
const {getAll}=require('../db');
const {authenticate}=require('../middleware/auth');
const router=express.Router();
router.get('/plans',authenticate,(req,res)=>res.json({plans:getAll('SELECT * FROM plans ORDER BY monthly_price').map(p=>({...p,features:JSON.parse(p.features_json)})),mode:'preview'}));
router.get('/invoices',authenticate,(req,res)=>res.json({invoices:getAll('SELECT * FROM invoices WHERE user_id=? ORDER BY date DESC',[req.user.id])}));
router.post('/checkout',authenticate,(req,res)=>res.status(503).json({error:'Payments are disabled. No charge or subscription change has been made.'}));
const webhookHandler=(req,res)=>res.status(503).json({error:'Payments disabled.'});
module.exports={router,webhookHandler};
