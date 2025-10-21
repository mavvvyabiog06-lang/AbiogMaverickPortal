const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { Low, JSONFile } = require('lowdb');
const path = require('path');

const app = express();
app.use(cors());
app.use(bodyParser.json());

const dbFile = path.join(__dirname, 'users.json');
const adapter = new JSONFile(dbFile);
const db = new Low(adapter);

const JWT_SECRET = process.env.BLUEPORTAL_JWT || 'dev-secret-change-me';
const SALT_ROUNDS = 10;

(async function init(){
  await db.read();
  db.data = db.data || { users: [] };
  await db.write();
})();

app.get('/', (req,res)=>res.json({ok:true}));

app.post('/api/register', async (req,res)=>{
  const { name, email, password, studentId } = req.body;
  if(!name||!email||!password||!studentId) return res.status(400).json({error:'missing'});
  await db.read();
  const exists = db.data.users.find(u=>u.email===email.toLowerCase());
  if(exists) return res.status(409).json({error:'exists'});
  const hash = await bcrypt.hash(password, SALT_ROUNDS);
  const user = { id: Date.now().toString(36), name, email: email.toLowerCase(), passwordHash:hash, studentId, courses:[],assignments:[],grades:[] };
  db.data.users.push(user);
  await db.write();
  const token = jwt.sign({id:user.id,email:user.email}, JWT_SECRET, {expiresIn:'7d'});
  res.json({token,user:{name:user.name,email:user.email,studentId:user.studentId}});
});

app.post('/api/login', async (req,res)=>{
  const { email, password } = req.body;
  if(!email||!password) return res.status(400).json({error:'missing'});
  await db.read();
  const user = db.data.users.find(u=>u.email===email.toLowerCase());
  if(!user) return res.status(401).json({error:'invalid'});
  const ok = await bcrypt.compare(password, user.passwordHash || '');
  if(!ok) return res.status(401).json({error:'invalid'});
  const token = jwt.sign({id:user.id,email:user.email}, JWT_SECRET, {expiresIn:'7d'});
  res.json({token,user:{name:user.name,email:user.email,studentId:user.studentId,courses:user.courses,assignments:user.assignments,grades:user.grades}});
});

// protected example route
app.get('/api/me', async (req,res)=>{
  const auth = req.headers.authorization; if(!auth) return res.status(401).json({error:'noauth'});
  const parts = auth.split(' ');
  if(parts.length!==2) return res.status(401).json({error:'bad'});
  const token = parts[1];
  try{
    const payload = jwt.verify(token, JWT_SECRET);
    await db.read();
    const user = db.data.users.find(u=>u.id===payload.id);
    if(!user) return res.status(404).json({error:'no_user'});
    const clean = {name:user.name,email:user.email,studentId:user.studentId,courses:user.courses,assignments:user.assignments,grades:user.grades};
    res.json({user:clean});
  }catch(e){
    return res.status(401).json({error:'invalid'});
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, ()=>console.log('BluePortal server running on',PORT));
