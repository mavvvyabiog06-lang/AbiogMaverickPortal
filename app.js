// Simple client-side student portal logic
(function(){
  const qs = s=>document.querySelector(s);
  const qsa = s=>document.querySelectorAll(s);

  // Elements
  const yearEl = qs('#year');
  const authSection = qs('#authSection');
  const contentSection = qs('#contentSection');
  const registerCard = qs('#registerCard');
  const loginCard = qs('#loginCard');
  const showLogin = qs('#showLogin');
  const showRegister = qs('#showRegister');
  const registerForm = qs('#registerForm');
  const loginForm = qs('#loginForm');
  const regMsg = qs('#regMsg');
  const loginMsg = qs('#loginMsg');
  const logoutBtn = qs('#logoutBtn');
  const pageTitle = qs('#pageTitle');
  const welcome = qs('#welcome');
  const userEmail = qs('#userEmail');

  yearEl.textContent = new Date().getFullYear();

  // utility: simple utf8 -> array
  function str2ab(str){
    return new TextEncoder().encode(str);
  }

  async function hashPassword(pw, salt){
    const key = await crypto.subtle.importKey('raw', str2ab(pw), {name:'PBKDF2'}, false, ['deriveBits','deriveKey']);
    const derived = await crypto.subtle.deriveKey({name:'PBKDF2',salt: str2ab(salt),iterations: 100000,hash:'SHA-256'}, key, {name:'AES-GCM',length:256}, true, ['encrypt']);
    const exported = await crypto.subtle.exportKey('raw', derived);
    return Array.from(new Uint8Array(exported)).map(b=>b.toString(16).padStart(2,'0')).join('');
  }

  // storage helpers & backend config
  const API_BASE = 'http://localhost:3000'; // backend (dev)
  function getUsers(){
    try{return JSON.parse(localStorage.getItem('bp_users')||'[]')}catch(e){return []}
  }
  function saveUsers(users){localStorage.setItem('bp_users',JSON.stringify(users))}
  function setCurrent(email, token){
    localStorage.setItem('bp_current',email);
    if(token) localStorage.setItem('bp_token',token);
  }
  function getCurrent(){return localStorage.getItem('bp_current')}
  function getToken(){return localStorage.getItem('bp_token')}
  function clearCurrent(){localStorage.removeItem('bp_current'); localStorage.removeItem('bp_token')}

  // show/hide auth
  showLogin.addEventListener('click',()=>{registerCard.classList.add('hidden');loginCard.classList.remove('hidden');regMsg.textContent='';});
  showRegister.addEventListener('click',()=>{loginCard.classList.add('hidden');registerCard.classList.remove('hidden');loginMsg.textContent='';});

  registerForm.addEventListener('submit', async e=>{
    e.preventDefault();regMsg.textContent='';
    const fd = new FormData(registerForm);
    const name = fd.get('name').trim();
    const email = fd.get('email').trim().toLowerCase();
    const password = fd.get('password');
    const studentId = fd.get('studentId').trim();
    const program = fd.get('program');
    const yearLevel = fd.get('yearLevel');
    if(!name||!email||!password||!studentId||!program||!yearLevel){regMsg.textContent='Please fill all fields';return}
    // try backend register first
    try{
      const resp = await fetch(API_BASE + '/api/register', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,email,password,studentId})});
      if(resp.ok){
        const data = await resp.json();
        setCurrent(data.user.email, data.token);
        // store minimal for offline fallback
        const users = getUsers(); users.push({name:data.user.name,email:data.user.email,studentId:data.user.studentId,courses:[],assignments:[],grades:[]}); saveUsers(users);
  // UX: clear forms/messages and transition to dashboard with welcome modal
  registerForm.reset(); regMsg.textContent=''; loginMsg.textContent='';
  activateNav('dashboard');
  loginStateChanged();
  showWelcome(data.user.name);
        return;
      } else {
        const err = await resp.json().catch(()=>({}));
        if(resp.status===409){ regMsg.textContent='Account already exists'; return }
        // otherwise fall through to local
      }
    }catch(e){
      // backend unavailable, fall back to localStorage
      console.info('Backend register failed, falling back to local store');
    }

    const users = getUsers();
    if(users.find(u=>u.email===email)){regMsg.textContent='An account with that email already exists';return}
    const salt = crypto.getRandomValues(new Uint8Array(16)).reduce((s,b)=>s+b.toString(16).padStart(2,'0'),'');
    const pwHash = await hashPassword(password,salt);
    users.push({name,email,studentId,pwHash,salt,courses:[],assignments:[],grades:[]});
    saveUsers(users);
    setCurrent(email);
    loginStateChanged();
  });

  loginForm.addEventListener('submit', async e=>{
    e.preventDefault();loginMsg.textContent='';
    const fd = new FormData(loginForm);
    const email = fd.get('email').trim().toLowerCase();
    const password = fd.get('password');
    // try backend login
    try{
      const resp = await fetch(API_BASE + '/api/login', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password})});
      if(resp.ok){
        const data = await resp.json();
        setCurrent(data.user.email, data.token);
        // store user for offline
        const users = getUsers(); if(!users.find(u=>u.email===data.user.email)) { users.push({name:data.user.name,email:data.user.email,studentId:data.user.studentId,courses:data.user.courses||[],assignments:data.user.assignments||[],grades:data.user.grades||[]}); saveUsers(users); }
  // UX improvements after login
  loginForm.reset(); loginMsg.textContent=''; regMsg.textContent='';
  activateNav('dashboard');
  loginStateChanged();
  showWelcome(data.user.name);
        return;
      } else {
        // attempt to read error and fall back
      }
    }catch(e){
      console.info('Backend login failed, falling back to local store');
    }

    // fallback local authentication
    const users = getUsers();
    const user = users.find(u=>u.email===email);
    if(!user){loginMsg.textContent='Invalid credentials';return}
    const pwHash = await hashPassword(password,user.salt);
    if(pwHash!==user.pwHash){loginMsg.textContent='Invalid credentials';return}
    setCurrent(email);
    // local UX improvements
    loginForm.reset(); loginMsg.textContent=''; regMsg.textContent='';
    activateNav('dashboard');
    loginStateChanged();
    showWelcome((user && user.name) || '');
  });

  logoutBtn.addEventListener('click',()=>{clearCurrent();loginStateChanged();});

  // navigation
  qsa('.nav-btn').forEach(btn=>btn.addEventListener('click',e=>{
    const tab = btn.dataset.tab;
    if(tab){showTab(tab);qsa('.nav-btn').forEach(b=>b.classList.remove('active'));btn.classList.add('active')}
    if(btn.id==='logoutBtn') return;
  }));

  function activateNav(tabName){
    qsa('.nav-btn').forEach(b=>{b.classList.remove('active'); if(b.dataset.tab===tabName) b.classList.add('active');});
    showTab(tabName);
  }

  // display a brief welcome modal, then reveal dashboard with fade
  function showWelcome(name){
    const modal = qs('#welcomeModal');
    const nameEl = qs('#welcomeName');
    if(nameEl) nameEl.textContent = name || 'Student';
    if(!modal) return;
    modal.setAttribute('aria-hidden','false');
    // after short pause, hide modal and apply fade to dashboard
    setTimeout(()=>{
      modal.setAttribute('aria-hidden','true');
      const dash = qs('#dashboardTab');
      if(dash){
        // ensure hidden class removed then add fade
        dash.classList.remove('hidden');
        dash.classList.add('fade-in');
        // remove fade class after animation so future activations re-run
        setTimeout(()=>dash.classList.remove('fade-in'),400);
      }
    },1100);
  }

  function showTab(name){
    pageTitle.textContent = name.charAt(0).toUpperCase()+name.slice(1);
    qsa('.tab').forEach(t=>{t.classList.add('hidden');});
    const el = qs('#'+name+'Tab');
    if(el) el.classList.remove('hidden');
    // refresh some lists
    if(name==='dashboard') renderDashboard();
    if(name==='courses') renderCourses();
    if(name==='assignments') renderAssignments();
    if(name==='grades') renderGrades();
    if(name==='ledger') renderLedger();
  }

  // current user helper
  function getCurrentUser(){
    const email = getCurrent(); if(!email) return null; const users = getUsers(); return users.find(u=>u.email===email)||null
  }

  function loginStateChanged(){
    const user = getCurrentUser();
    const token = getToken();
    if(user){
      // visually and interactively remove auth area
      authSection.classList.add('hidden');
      authSection.setAttribute('aria-hidden','true');
      // remove from tab order
      authSection.querySelectorAll('input,button,a,select,textarea').forEach(el=>el.setAttribute('tabindex','-1'));
      contentSection.classList.remove('hidden');
      contentSection.setAttribute('aria-hidden','false');
      welcome.textContent = `Hello, ${user.name}`;
      userEmail.textContent = user.email + (token? ' • Online':' • Offline');
      // pre-fill profile
      const pf = qs('#profileForm'); if(pf){pf.name.value = user.name; pf.email.value = user.email; pf.studentId.value = user.studentId}
      updateProfileDisplay();
      showTab('dashboard');
    } else {
      // restore auth area
      authSection.classList.remove('hidden');
      authSection.setAttribute('aria-hidden','false');
      authSection.querySelectorAll('input,button,a,select,textarea').forEach(el=>el.removeAttribute('tabindex'));
      contentSection.classList.add('hidden');
      contentSection.setAttribute('aria-hidden','true');
      registerCard.classList.remove('hidden'); loginCard.classList.add('hidden');
    }
  }

  // dashboard renderers
  function renderDashboard(){
    const u = getCurrentUser();
    if(!u) return;
    qs('#courseCount').textContent = u.courses.length;
    qs('#assignCount').textContent = u.assignments.length;
    const gpa = computeGPA(u.grades);
    qs('#gpa').textContent = gpa.toFixed(2);
    
    // Update dashboard overview
    updateDashboardOverview();
  }
  
  // Update dashboard overview
  function updateDashboardOverview() {
    const u = getCurrentUser();
    if (!u) return;
    
    // Enrolled courses count
    const enrolledCount = u.enrolledCourses ? u.enrolledCourses.length : 0;
    qs('#dashboardEnrolledCount').textContent = enrolledCount;
    
    // Assignments count
    const assignmentsCount = u.assignments ? u.assignments.length : 0;
    qs('#dashboardAssignmentsCount').textContent = assignmentsCount;
    
    // Calculate GWA
    let gwa = 0.00;
    if (u.grades && u.grades.length > 0) {
      const totalScore = u.grades.reduce((sum, grade) => sum + (grade.score || 0), 0);
      gwa = u.grades.length > 0 ? (totalScore / u.grades.length) : 0;
    }
    qs('#dashboardGWA').textContent = gwa.toFixed(2);
  }

  function computeGPA(grades){
    if(!grades||grades.length===0) return 0.00;
    const avg = grades.reduce((s,g)=>s+g.score,0)/grades.length;
    // scale 0-100 to 0-4
    return Math.min(4, (avg/100)*4);
  }

  // courses
  function renderCourses(){
    const u = getCurrentUser(); if(!u) return;
    const list = qs('#coursesList'); list.innerHTML='';
    if(u.courses.length===0) list.innerHTML='<p class="muted">No courses yet.</p>';
    u.courses.forEach((c,idx)=>{
      const div = document.createElement('div'); div.className='card'; div.style.marginBottom='8px';
      div.innerHTML = `<strong>${c.title}</strong> <small class="muted">${c.code}</small> <div style="float:right"><button data-i="${idx}" class="rm">Remove</button></div>`;
      list.appendChild(div);
    });
    qsa('.rm').forEach(btn=>btn.addEventListener('click',e=>{const i=+btn.dataset.i; removeCourse(i)}));
  }
  function removeCourse(i){
    const u = getCurrentUser(); if(!u) return; u.courses.splice(i,1); updateUser(u); renderCourses(); renderDashboard();
  }

  qs('#addCourseForm').addEventListener('submit',e=>{
    e.preventDefault(); 
    const fd=new FormData(e.target); 
    const title=fd.get('title').trim(); 
    const code=fd.get('code').trim(); 
    const professor=fd.get('professor').trim();
    const credits=fd.get('credits');
    const description=fd.get('description').trim();
    const schedule=fd.get('schedule').trim();
    const year=fd.get('year');
    if(!title||!code||!professor||!credits||!description||!schedule||!year) return; 
    const u=getCurrentUser(); 
    u.courses.push({title,code,professor,credits,description,schedule,year}); 
    updateUser(u); 
    e.target.reset(); 
    renderCourses(); 
    renderDashboard();
  });

  // assignments
  function renderAssignments(){
    const u = getCurrentUser(); if(!u) return; const list = qs('#assignList'); list.innerHTML=''; if(u.assignments.length===0) list.innerHTML='<p class="muted">No assignments yet.</p>';
    u.assignments.forEach((a,idx)=>{
      const div=document.createElement('div'); div.className='card'; div.style.marginBottom='8px'; div.innerHTML=`<strong>${a.title}</strong> <small class="muted">Due: ${a.due}</small> <div style="float:right"><button data-i="${idx}" class="rmA">Done</button></div>`; list.appendChild(div);
    });
    qsa('.rmA').forEach(b=>b.addEventListener('click',e=>{const i=+b.dataset.i; completeAssign(i)}));
  }
  function completeAssign(i){const u=getCurrentUser(); u.assignments.splice(i,1); updateUser(u); renderAssignments(); renderDashboard();}
  qs('#addAssignForm').addEventListener('submit',e=>{e.preventDefault(); const fd=new FormData(e.target); const title=fd.get('title').trim(); const due=fd.get('due'); if(!title||!due) return; const u=getCurrentUser(); u.assignments.push({title,due}); updateUser(u); e.target.reset(); renderAssignments(); renderDashboard();});

  // grades
  function renderGrades(){const u=getCurrentUser(); if(!u) return; const list=qs('#gradesList'); list.innerHTML=''; if(u.grades.length===0) list.innerHTML='<p class="muted">No grades yet.</p>'; u.grades.forEach(g=>{const div=document.createElement('div');div.className='card';div.style.marginBottom='8px';div.innerHTML=`<strong>${g.item}</strong><div class="muted">Score: ${g.score}</div>`;list.appendChild(div);});}

  // ledger functionality
  function renderLedger(){
    const u = getCurrentUser();
    if(!u) return;
    
    // Initialize account data if not exists
    if(!u.account) {
      u.account = { balance: 0, transactions: [] };
      updateUser(u);
    }
    
    // Update balance display
    const balanceEl = qs('#accountBalance');
    if(balanceEl) {
      balanceEl.textContent = `₱${u.account.balance.toFixed(2)}`;
    }
    
    // Update tuition payment options
    updateTuitionPaymentOptions();
    
    // Render transaction list
    const list = qs('#transactionList');
    if(!list) return;
    
    list.innerHTML = '';
    if(u.account.transactions.length === 0) {
      list.innerHTML = '<p class="muted">No transactions yet.</p>';
      return;
    }
    
    // Create transaction table
    const table = document.createElement('table');
    table.className = 'transaction-table';
    table.innerHTML = `
      <thead>
        <tr>
          <th>Date</th>
          <th>Type</th>
          <th>Description</th>
          <th>Amount</th>
          <th>Status</th>
          <th>Balance</th>
        </tr>
      </thead>
      <tbody></tbody>
    `;
    
    const tbody = table.querySelector('tbody');
    
    // Sort transactions by date (newest first)
    const sortedTransactions = [...u.account.transactions].sort((a, b) => new Date(b.date) - new Date(a.date));
    
    sortedTransactions.forEach(transaction => {
      const row = document.createElement('tr');
      const typeClass = transaction.type === 'deposit' ? 'deposit' : 'withdrawal';
      const amountClass = transaction.type === 'deposit' ? 'positive' : 'negative';
      const statusClass = transaction.status === 'paid' ? 'paid' : transaction.status === 'pending' ? 'pending' : '';
      
      row.innerHTML = `
        <td>${new Date(transaction.date).toLocaleDateString()}</td>
        <td><span class="transaction-type ${typeClass}">${transaction.type.charAt(0).toUpperCase() + transaction.type.slice(1)}</span></td>
        <td>${transaction.description}</td>
        <td class="amount ${amountClass}">${transaction.type === 'deposit' ? '+' : '-'}₱${transaction.amount.toFixed(2)}</td>
        <td><span class="transaction-status ${statusClass}">${transaction.status || 'completed'}</span></td>
        <td>₱${transaction.balance.toFixed(2)}</td>
      `;
      tbody.appendChild(row);
    });
    
    list.appendChild(table);
  }
  
  // Update tuition payment options
  function updateTuitionPaymentOptions() {
    const u = getCurrentUser();
    const paymentOptions = qs('#paymentOptions');
    const cashPaymentOptions = qs('#cashPaymentOptions');
    
    if (!u || !u.enrolledCourses || u.enrolledCourses.length === 0) {
      paymentOptions.innerHTML = '<p class="muted">No pending tuition fees.</p>';
      cashPaymentOptions.innerHTML = '<p class="muted">No pending tuition fees.</p>';
      return;
    }
    
    const totalTuition = u.enrolledCourses.reduce((sum, course) => sum + course.price, 0);
    const hasPendingTuition = u.account && u.account.transactions.some(t => t.category === 'tuition' && t.status === 'pending');
    
    if (hasPendingTuition) {
      // Online payment option
      paymentOptions.innerHTML = `
        <div class="tuition-payment-section">
          <h5>Pending Tuition Payment</h5>
          <button class="payment-btn tuition-payment" data-amount="${totalTuition}" data-desc="Tuition Payment">
            <div class="payment-icon">💳</div>
            <div class="payment-info">
              <div class="payment-title">Pay Online</div>
              <div class="payment-amount">₱${totalTuition.toFixed(2)}</div>
              <div class="payment-status pending">Status: Pending</div>
            </div>
          </button>
        </div>
      `;
      
      // Cash payment option
      cashPaymentOptions.innerHTML = `
        <div class="cash-payment-card">
          <button class="payment-btn cash-payment" data-amount="${totalTuition}" data-desc="Cash Tuition Payment">
            <div class="payment-icon">💵</div>
            <div class="payment-info">
              <div class="payment-title">Pay Cash</div>
              <div class="payment-amount">₱${totalTuition.toFixed(2)}</div>
              <div class="payment-status pending">Status: Pending</div>
            </div>
          </button>
        </div>
      `;
      
      // Add event listeners
      qs('.tuition-payment').addEventListener('click', () => {
        payTuitionFee(totalTuition, 'online');
      });
      
      qs('.cash-payment').addEventListener('click', () => {
        payTuitionFee(totalTuition, 'cash');
      });
    } else {
      paymentOptions.innerHTML = '<p class="muted">No pending tuition fees.</p>';
      cashPaymentOptions.innerHTML = '<p class="muted">No pending tuition fees.</p>';
    }
  }
  
  // Pay tuition fee
  function payTuitionFee(amount, paymentMethod = 'online') {
    const u = getCurrentUser();
    if (!u || !u.account) return;
    
    // For online payment, check if user has sufficient balance
    if (paymentMethod === 'online' && u.account.balance < amount) {
      alert('Insufficient funds to pay tuition fee online.');
      return;
    }
    
    // Find the pending tuition transaction
    const tuitionTransaction = u.account.transactions.find(t => t.category === 'tuition' && t.status === 'pending');
    if (!tuitionTransaction) return;
    
    // Update transaction status to paid
    tuitionTransaction.status = 'paid';
    tuitionTransaction.paymentMethod = paymentMethod;
    
    // For cash payment, add the amount to account balance (simulating cash deposit)
    if (paymentMethod === 'cash') {
      u.account.balance += amount;
      
      // Add cash deposit transaction
      const cashDepositTransaction = {
        id: Date.now() + 1,
        type: 'deposit',
        amount: amount,
        description: `Cash Payment - Tuition Fee`,
        date: new Date().toISOString(),
        balance: u.account.balance,
        category: 'cash_payment'
      };
      u.account.transactions.push(cashDepositTransaction);
    }
    
    // Update enrollment status
    u.enrollmentStatus = 'officially_enrolled';
    u.pendingTuition = 0;
    
    updateUser(u);
    
    // Show success message
    const paymentType = paymentMethod === 'cash' ? 'cash' : 'online';
    qs('#transactionMsg').textContent = `Tuition fee of ₱${amount.toFixed(2)} paid via ${paymentType} successfully! You are now officially enrolled.`;
    qs('#transactionMsg').style.background = '#f0f9ff';
    qs('#transactionMsg').style.color = '#0369a1';
    qs('#transactionMsg').style.border = '1px solid #bae6fd';
    setTimeout(() => {
      qs('#transactionMsg').textContent = '';
      qs('#transactionMsg').style.background = '';
      qs('#transactionMsg').style.color = '';
      qs('#transactionMsg').style.border = '';
    }, 5000);
    
    // Refresh displays
    renderLedger();
    updateEnrollmentDisplay();
  }
  
  // Add transaction form handler
  qs('#addTransactionForm').addEventListener('submit', e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const type = fd.get('type');
    const amount = parseFloat(fd.get('amount'));
    const description = fd.get('description').trim();
    
    if(!amount || amount <= 0) {
      qs('#transactionMsg').textContent = 'Please enter a valid amount';
      return;
    }
    
    const u = getCurrentUser();
    if(!u) return;
    
    // Initialize account if not exists
    if(!u.account) {
      u.account = { balance: 0, transactions: [] };
    }
    
    // Check if withdrawal would result in negative balance
    if(type === 'withdrawal' && u.account.balance < amount) {
      qs('#transactionMsg').textContent = 'Insufficient funds';
      return;
    }
    
    // Calculate new balance
    const newBalance = type === 'deposit' 
      ? u.account.balance + amount 
      : u.account.balance - amount;
    
    // Create transaction record
    const transaction = {
      id: Date.now(),
      type: type,
      amount: amount,
      description: description,
      date: new Date().toISOString(),
      balance: newBalance
    };
    
    // Update user account
    u.account.balance = newBalance;
    u.account.transactions.push(transaction);
    updateUser(u);
    
    // Clear form and refresh display
    e.target.reset();
    qs('#transactionMsg').textContent = 'Transaction added successfully';
    setTimeout(() => qs('#transactionMsg').textContent = '', 2000);
    renderLedger();
  });
  
  // Payment simulation functionality
  qsa('.payment-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const amount = parseFloat(btn.dataset.amount);
      const description = btn.dataset.desc;
      
      const u = getCurrentUser();
      if (!u) return;
      
      // Initialize account if not exists
      if (!u.account) {
        u.account = { balance: 0, transactions: [] };
      }
      
      // Check if withdrawal would result in negative balance
      if (u.account.balance < amount) {
        qs('#transactionMsg').textContent = 'Insufficient funds for this payment';
        qs('#transactionMsg').style.background = '#fef2f2';
        qs('#transactionMsg').style.color = '#dc2626';
        qs('#transactionMsg').style.border = '1px solid #fecaca';
        setTimeout(() => {
          qs('#transactionMsg').textContent = '';
          qs('#transactionMsg').style.background = '';
          qs('#transactionMsg').style.color = '';
          qs('#transactionMsg').style.border = '';
        }, 3000);
        return;
      }
      
      // Calculate new balance
      const newBalance = u.account.balance - amount;
      
      // Create transaction record
      const transaction = {
        id: Date.now(),
        type: 'withdrawal',
        amount: amount,
        description: description,
        date: new Date().toISOString(),
        balance: newBalance
      };
      
      // Update user account
      u.account.balance = newBalance;
      u.account.transactions.push(transaction);
      updateUser(u);
      
      // Show success message
      qs('#transactionMsg').textContent = `Payment of ₱${amount.toFixed(2)} for ${description} completed successfully!`;
      qs('#transactionMsg').style.background = '#f0f9ff';
      qs('#transactionMsg').style.color = '#0369a1';
      qs('#transactionMsg').style.border = '1px solid #bae6fd';
      setTimeout(() => {
        qs('#transactionMsg').textContent = '';
        qs('#transactionMsg').style.background = '';
        qs('#transactionMsg').style.color = '';
        qs('#transactionMsg').style.border = '';
      }, 3000);
      
      // Refresh ledger display
      renderLedger();
      
      // Add visual feedback to button
      btn.style.transform = 'scale(0.95)';
      btn.style.background = '#dcfce7';
      btn.style.borderColor = '#10b981';
      setTimeout(() => {
        btn.style.transform = '';
        btn.style.background = '';
        btn.style.borderColor = '';
      }, 200);
    });
  });
  
  // Print ledger functionality
  qs('#printLedgerBtn').addEventListener('click', () => {
    const u = getCurrentUser();
    if (!u || !u.account || u.account.transactions.length === 0) {
      alert('No transactions to print');
      return;
    }
    
    // Create print content
    const printContent = `
      <html>
        <head>
          <title>Transaction Ledger - ${u.name}</title>
          <style>
            body { font-family: Arial, sans-serif; margin: 20px; }
            .header { text-align: center; margin-bottom: 30px; }
            .balance { font-size: 24px; font-weight: bold; color: #333; }
            table { width: 100%; border-collapse: collapse; margin-top: 20px; }
            th, td { border: 1px solid #333; padding: 8px; text-align: left; }
            th { background-color: #f0f0f0; font-weight: bold; }
            .positive { color: #059669; }
            .negative { color: #dc2626; }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>ICCT Student Portal</h1>
            <h2>Transaction Ledger</h2>
            <p><strong>Student:</strong> ${u.name}</p>
            <p><strong>Student ID:</strong> ${u.studentId}</p>
            <p><strong>Email:</strong> ${u.email}</p>
            <p><strong>Current Balance:</strong> <span class="balance">₱${u.account.balance.toFixed(2)}</span></p>
            <p><strong>Print Date:</strong> ${new Date().toLocaleDateString()}</p>
          </div>
          
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Description</th>
                <th>Amount</th>
                <th>Balance</th>
              </tr>
            </thead>
            <tbody>
              ${u.account.transactions
                .sort((a, b) => new Date(b.date) - new Date(a.date))
                .map(transaction => `
                  <tr>
                    <td>${new Date(transaction.date).toLocaleDateString()}</td>
                    <td>${transaction.type.charAt(0).toUpperCase() + transaction.type.slice(1)}</td>
                    <td>${transaction.description}</td>
                    <td class="${transaction.type === 'deposit' ? 'positive' : 'negative'}">
                      ${transaction.type === 'deposit' ? '+' : '-'}₱${transaction.amount.toFixed(2)}
                    </td>
                    <td>₱${transaction.balance.toFixed(2)}</td>
                  </tr>
                `).join('')}
            </tbody>
          </table>
        </body>
      </html>
    `;
    
    // Open print window
    const printWindow = window.open('', '_blank');
    printWindow.document.write(printContent);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
    printWindow.close();
  });

  // profile image functionality
  const imageInput = qs('#imageInput');
  const profileImg = qs('#profileImg');
  const profilePlaceholder = qs('#profilePlaceholder');
  const changePhotoBtn = qs('#changePhotoBtn');
  
  changePhotoBtn.addEventListener('click', () => {
    imageInput.click();
  });
  
  imageInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (e) => {
        profileImg.src = e.target.result;
        profileImg.style.display = 'block';
        profilePlaceholder.style.display = 'none';
        
        // Save image to user data
        const u = getCurrentUser();
        if (u) {
          u.profileImage = e.target.result;
          updateUser(u);
        }
      };
      reader.readAsDataURL(file);
    }
  });
  
  // Load existing profile image
  function loadProfileImage() {
    const u = getCurrentUser();
    if (u && u.profileImage) {
      profileImg.src = u.profileImage;
      profileImg.style.display = 'block';
      profilePlaceholder.style.display = 'none';
    }
  }
  
  // Update profile display
  function updateProfileDisplay() {
    const u = getCurrentUser();
    if (u) {
      qs('#profileName').textContent = u.name;
      qs('#profileEmail').textContent = u.email;
      qs('#profileStudentId').textContent = `Student ID: ${u.studentId}`;
      loadProfileImage();
    }
  }

  // profile save
  qs('#profileForm').addEventListener('submit',e=>{e.preventDefault(); const fd=new FormData(e.target); const name=fd.get('name').trim(); const studentId=fd.get('studentId').trim(); const u=getCurrentUser(); u.name=name; u.studentId=studentId; updateUser(u); qs('#profileMsg').textContent='Profile saved successfully!'; setTimeout(()=>qs('#profileMsg').textContent='',3000); welcome.textContent = `Hello, ${u.name}`; updateProfileDisplay();});

  function updateUser(updated){
    const users = getUsers(); const idx = users.findIndex(x=>x.email===updated.email); if(idx>-1){users[idx]=updated; saveUsers(users); setCurrent(updated.email);}  
  }

  // initial seed for first-time experience
  (function seed(){
    const users = getUsers(); if(users.length===0){
      // create demo user
      const demo = {name:'Demo Student',email:'demo@school.edu',studentId:'S12345',program:'CS',yearLevel:'2nd Year',pwHash:'',salt:'',courses:[{title:'Intro to CS',code:'CS101',professor:'Prof. Maria Santos',credits:3,description:'Fundamentals of computer science',schedule:'MWF 8:00-9:00 AM',year:'1st Year'},{title:'Data Structures',code:'CS201',professor:'Prof. David Martinez',credits:3,description:'Advanced programming concepts',schedule:'MWF 9:00-10:00 AM',year:'2nd Year'}],assignments:[{title:'Homework 1',due:'2025-10-30'}],grades:[{item:'CS101 Midterm',score:82}],account:{balance:1500,transactions:[{id:1,type:'deposit',amount:2000,description:'Initial deposit',date:'2024-01-15T00:00:00.000Z',balance:2000},{id:2,type:'withdrawal',amount:500,description:'Tuition payment',date:'2024-01-20T00:00:00.000Z',balance:1500}]},profileImage:''};
      users.push(demo); saveUsers(users);
    }
  })();

  // Enrollment System
  let enrolledCourses = [];
  let availableCourses = [];
  
  // Initialize available courses with pricing and slots
  function initializeAvailableCourses() {
    availableCourses = [
      { id: 'CS101', title: 'CS 101 - Introduction to Computer Science', professor: 'Prof. Maria Santos', credits: 3, price: 1500, totalSlots: 25, availableSlots: 18, schedule: 'MWF 8:00-9:00 AM', description: 'Fundamentals of computer science and programming' },
      { id: 'MATH101', title: 'MATH 101 - College Algebra', professor: 'Prof. John Rodriguez', credits: 3, price: 1200, totalSlots: 30, availableSlots: 22, schedule: 'TTH 10:00-11:30 AM', description: 'Algebraic concepts and problem-solving techniques' },
      { id: 'ENG101', title: 'ENG 101 - English Communication', professor: 'Prof. Anna Cruz', credits: 3, price: 1000, totalSlots: 35, availableSlots: 28, schedule: 'MWF 1:00-2:00 PM', description: 'Written and oral communication skills' },
      { id: 'CS201', title: 'CS 201 - Data Structures and Algorithms', professor: 'Prof. James Anderson', credits: 3, price: 1800, totalSlots: 20, availableSlots: 15, schedule: 'MWF 9:00-10:00 AM', description: 'Advanced programming concepts and algorithm design' },
      { id: 'MATH201', title: 'MATH 201 - Calculus I', professor: 'Prof. Jennifer Lee', credits: 4, price: 1600, totalSlots: 25, availableSlots: 20, schedule: 'TTH 9:00-10:30 AM', description: 'Differential and integral calculus' },
      { id: 'CS202', title: 'CS 202 - Database Management Systems', professor: 'Prof. Maria Santos', credits: 3, price: 1700, totalSlots: 22, availableSlots: 18, schedule: 'TTH 11:00-12:30 PM', description: 'Database design, implementation, and management' }
    ];
  }
  
  // Load enrolled courses from user data
  function loadEnrolledCourses() {
    const u = getCurrentUser();
    if (u && u.enrolledCourses) {
      enrolledCourses = u.enrolledCourses;
    } else {
      enrolledCourses = [];
    }
    updateEnrollmentDisplay();
  }
  
  // Update enrollment display
  function updateEnrollmentDisplay() {
    const enrolledCount = enrolledCourses.length;
    const totalUnits = enrolledCourses.reduce((sum, course) => sum + course.credits, 0);
    const totalAmount = enrolledCourses.reduce((sum, course) => sum + course.price, 0);
    
    qs('#enrolledCount').textContent = enrolledCount;
    qs('#totalUnits').textContent = totalUnits;
    qs('#totalAmount').textContent = `₱${totalAmount.toFixed(2)}`;
    
    // Check enrollment status
    const u = getCurrentUser();
    let statusText = 'Not Enrolled';
    let statusClass = 'not-enrolled';
    
    if (u && u.enrollmentStatus) {
      if (u.enrollmentStatus === 'officially_enrolled') {
        statusText = 'Officially Enrolled';
        statusClass = 'officially-enrolled';
      } else if (u.enrollmentStatus === 'pending') {
        statusText = 'Pending Payment';
        statusClass = 'pending';
      }
    } else if (enrolledCount > 0) {
      statusText = 'Pending Enrollment';
      statusClass = 'pending-enrollment';
    }
    
    qs('#paymentStatus').textContent = statusText;
    qs('#paymentStatus').className = `summary-value ${statusClass}`;
    
    // Enable/disable print button
    qs('#printFormBtn').disabled = enrolledCount === 0;
    
    // Update enrolled courses list
    const enrolledList = qs('#enrolledList');
    if (enrolledCourses.length === 0) {
      enrolledList.innerHTML = '<p class="no-courses">No courses enrolled yet. Click "Enroll in Courses" to start.</p>';
    } else {
      enrolledList.innerHTML = enrolledCourses.map(course => `
        <div class="enrolled-course-item">
          <div class="enrolled-course-info">
            <h6>${course.title}</h6>
            <p>${course.professor} • ${course.credits} units • ${course.schedule}</p>
            <p>₱${course.price.toFixed(2)}</p>
          </div>
          <div class="enrolled-course-actions">
            <button class="drop-course-btn" data-course="${course.id}">Drop</button>
          </div>
        </div>
      `).join('');
      
      // Add drop course event listeners
      qsa('.drop-course-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
          const courseId = e.target.dataset.course;
          dropCourse(courseId);
        });
      });
    }
  }
  
  // Drop course
  function dropCourse(courseId) {
    enrolledCourses = enrolledCourses.filter(course => course.id !== courseId);
    saveEnrolledCourses();
    updateEnrollmentDisplay();
  }
  
  // Save enrolled courses to user data
  function saveEnrolledCourses() {
    const u = getCurrentUser();
    if (u) {
      u.enrolledCourses = enrolledCourses;
      updateUser(u);
    }
  }
  
  // Open enrollment modal
  qs('#enrollBtn').addEventListener('click', () => {
    openEnrollmentModal();
  });
  
  // Open enrollment modal
  function openEnrollmentModal() {
    const modal = qs('#enrollmentModal');
    const availableCoursesEl = qs('#availableCourses');
    
    // Populate available courses
    availableCoursesEl.innerHTML = availableCourses.map(course => {
      const isEnrolled = enrolledCourses.some(ec => ec.id === course.id);
      const isFull = course.availableSlots === 0;
      
      return `
        <div class="course-card ${isEnrolled ? 'enrolled' : ''} ${isFull ? 'full' : ''}">
          <div class="course-header">
            <h5>${course.title}</h5>
            <span class="course-credits">${course.credits} units</span>
          </div>
          <p class="course-professor">${course.professor}</p>
          <p class="course-description">${course.description}</p>
          <div class="course-schedule">${course.schedule}</div>
          <div class="course-pricing">
            <span class="course-price">₱${course.price.toFixed(2)}</span>
            <span class="course-slots">${course.availableSlots}/${course.totalSlots} slots available</span>
          </div>
          <div class="course-actions">
            <button class="enroll-course-btn" data-course="${course.id}" ${isEnrolled ? 'disabled' : ''} ${isFull ? 'disabled' : ''}>
              ${isEnrolled ? 'Enrolled' : isFull ? 'Full' : 'Enroll'}
            </button>
          </div>
        </div>
      `;
    }).join('');
    
    // Add enroll button event listeners
    qsa('.enroll-course-btn').forEach(btn => {
      if (!btn.disabled) {
        btn.addEventListener('click', (e) => {
          const courseId = e.target.dataset.course;
          enrollInCourse(courseId);
        });
      }
    });
    
    updateEnrollmentSummary();
    modal.setAttribute('aria-hidden', 'false');
  }
  
  // Enroll in course
  function enrollInCourse(courseId) {
    const course = availableCourses.find(c => c.id === courseId);
    if (course && course.availableSlots > 0) {
      enrolledCourses.push(course);
      course.availableSlots--;
      saveEnrolledCourses();
      updateEnrollmentSummary();
      openEnrollmentModal(); // Refresh modal
    }
  }
  
  // Update enrollment summary in modal
  function updateEnrollmentSummary() {
    const totalCourses = enrolledCourses.length;
    const totalUnits = enrolledCourses.reduce((sum, course) => sum + course.credits, 0);
    const totalAmount = enrolledCourses.reduce((sum, course) => sum + course.price, 0);
    
    qs('#modalCourseCount').textContent = totalCourses;
    qs('#modalTotalUnits').textContent = totalUnits;
    qs('#modalTotalAmount').textContent = `₱${totalAmount.toFixed(2)}`;
  }
  
  // Confirm enrollment
  qs('#confirmEnrollment').addEventListener('click', () => {
    if (enrolledCourses.length > 0) {
      addTuitionToLedger();
    }
    qs('#enrollmentModal').setAttribute('aria-hidden', 'true');
    updateEnrollmentDisplay();
  });
  
  // Add tuition to ledger
  function addTuitionToLedger() {
    const u = getCurrentUser();
    if (!u) return;
    
    const totalAmount = enrolledCourses.reduce((sum, course) => sum + course.price, 0);
    
    // Initialize account if not exists
    if (!u.account) {
      u.account = { balance: 0, transactions: [] };
    }
    
    // Create tuition transaction
    const tuitionTransaction = {
      id: Date.now(),
      type: 'withdrawal',
      amount: totalAmount,
      description: `Tuition Fee - ${enrolledCourses.length} courses`,
      date: new Date().toISOString(),
      balance: u.account.balance - totalAmount,
      category: 'tuition',
      status: 'pending'
    };
    
    // Update user account
    u.account.balance -= totalAmount;
    u.account.transactions.push(tuitionTransaction);
    
    // Update enrollment status
    u.enrollmentStatus = 'pending';
    u.pendingTuition = totalAmount;
    
    updateUser(u);
    
    // Refresh ledger if it's currently displayed
    if (!qs('#ledgerTab').classList.contains('hidden')) {
      renderLedger();
    }
  }
  
  // Cancel enrollment
  qs('#cancelEnrollment').addEventListener('click', () => {
    qs('#enrollmentModal').setAttribute('aria-hidden', 'true');
  });
  
  // Close enrollment modal
  qs('#closeEnrollmentModal').addEventListener('click', () => {
    qs('#enrollmentModal').setAttribute('aria-hidden', 'true');
  });
  
  // Print registration form
  qs('#printFormBtn').addEventListener('click', () => {
    openRegistrationForm();
  });
  
  // Open registration form
  function openRegistrationForm() {
    const u = getCurrentUser();
    if (!u || enrolledCourses.length === 0) return;
    
    const totalAmount = enrolledCourses.reduce((sum, course) => sum + course.price, 0);
    const isOfficiallyEnrolled = u.enrollmentStatus === 'officially_enrolled';
    const formType = isOfficiallyEnrolled ? 'Original Registration Form' : 'PENDING Student Form';
    
    qs('#formTitle').textContent = formType;
    
    const formContent = `
      <div class="form-header">
        <h3>ICCT COLLEGES</h3>
        <p>Student Registration Form</p>
        <p><strong>Academic Year 2024-2025</strong></p>
      </div>
      
      <div class="form-section">
        <h4>Student Information</h4>
        <div class="student-info">
          <div class="info-item">
            <div class="info-label">Full Name</div>
            <div class="info-value">${u.name}</div>
          </div>
          <div class="info-item">
            <div class="info-label">Student ID</div>
            <div class="info-value">${u.studentId}</div>
          </div>
          <div class="info-item">
            <div class="info-label">Email</div>
            <div class="info-value">${u.email}</div>
          </div>
          <div class="info-item">
            <div class="info-label">Program</div>
            <div class="info-value">${u.program || 'Bachelor of Science in Computer Science'}</div>
          </div>
          <div class="info-item">
            <div class="info-label">Year Level</div>
            <div class="info-value">${u.yearLevel || '2nd Year'}</div>
          </div>
          <div class="info-item">
            <div class="info-label">Date</div>
            <div class="info-value">${new Date().toLocaleDateString()}</div>
          </div>
        </div>
      </div>
      
      <div class="form-section">
        <h4>Enrolled Courses</h4>
        <table class="enrolled-courses-table">
          <thead>
            <tr>
              <th>Course Code</th>
              <th>Course Title</th>
              <th>Professor</th>
              <th>Units</th>
              <th>Schedule</th>
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>
            ${enrolledCourses.map(course => `
              <tr>
                <td>${course.id}</td>
                <td>${course.title}</td>
                <td>${course.professor}</td>
                <td>${course.credits}</td>
                <td>${course.schedule}</td>
                <td>₱${course.price.toFixed(2)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        
        <div class="total-section">
          <div>
            <strong>Total Amount: <span class="total-amount">₱${totalAmount.toFixed(2)}</span></strong>
          </div>
        </div>
      </div>
      
      <div class="payment-status ${isOfficiallyEnrolled ? 'paid' : 'pending'}">
        <strong>Payment Status: ${isOfficiallyEnrolled ? 'PAID' : 'PENDING'}</strong>
        ${isOfficiallyEnrolled ? '<p>Tuition fee has been paid. This is an Original Registration Form.</p>' : '<p>Tuition fee not yet paid. This is a PENDING Student Form.</p>'}
      </div>
    `;
    
    qs('#registrationFormContent').innerHTML = formContent;
    qs('#registrationModal').setAttribute('aria-hidden', 'false');
  }
  
  // Print form
  qs('#printForm').addEventListener('click', () => {
    const formContent = qs('#registrationFormContent').innerHTML;
    const u = getCurrentUser();
    const totalAmount = enrolledCourses.reduce((sum, course) => sum + course.price, 0);
    const isOfficiallyEnrolled = u.enrollmentStatus === 'officially_enrolled';
    const formType = isOfficiallyEnrolled ? 'Original Registration Form' : 'PENDING Student Form';
    
    const printContent = `
      <html>
        <head>
          <title>${formType} - ${u.name}</title>
          <style>
            body { font-family: Arial, sans-serif; margin: 20px; line-height: 1.6; }
            .form-header { text-align: center; margin-bottom: 30px; border-bottom: 2px solid #333; padding-bottom: 20px; }
            .form-header h3 { font-size: 24px; margin: 0; }
            .form-section { margin-bottom: 25px; }
            .student-info { display: grid; grid-template-columns: repeat(3, 1fr); gap: 15px; margin-bottom: 20px; }
            .info-item { border: 1px solid #ccc; padding: 10px; }
            .info-label { font-weight: bold; font-size: 12px; color: #666; }
            .info-value { font-size: 14px; margin-top: 5px; }
            .enrolled-courses-table { width: 100%; border-collapse: collapse; margin: 20px 0; }
            .enrolled-courses-table th, .enrolled-courses-table td { border: 1px solid #333; padding: 8px; text-align: left; }
            .enrolled-courses-table th { background: #f0f0f0; font-weight: bold; }
            .total-section { text-align: right; margin-top: 20px; font-size: 16px; font-weight: bold; }
            .payment-status { text-align: center; margin-top: 30px; padding: 15px; border: 2px solid #333; font-weight: bold; }
            .payment-status.paid { background: #d4edda; }
            .payment-status.pending { background: #fff3cd; }
          </style>
        </head>
        <body>
          ${formContent}
        </body>
      </html>
    `;
    
    const printWindow = window.open('', '_blank');
    printWindow.document.write(printContent);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
    printWindow.close();
  });
  
  // Close registration modal
  qs('#closeRegistrationModal').addEventListener('click', () => {
    qs('#registrationModal').setAttribute('aria-hidden', 'true');
  });
  
  qs('#closeForm').addEventListener('click', () => {
    qs('#registrationModal').setAttribute('aria-hidden', 'true');
  });

  // Initialize enrollment system
  initializeAvailableCourses();
  loadEnrolledCourses();

  // Event Attendance System
  qsa('.attendance-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const event = e.target.dataset.event;
      const isGoing = e.target.classList.contains('going');
      
      // Update button states
      const eventItem = e.target.closest('.event-item');
      const allBtns = eventItem.querySelectorAll('.attendance-btn');
      allBtns.forEach(b => {
        b.style.opacity = '0.5';
        b.disabled = true;
      });
      e.target.style.opacity = '1';
      e.target.style.background = isGoing ? '#10b981' : '#f59e0b';
      e.target.style.color = 'white';
      
      // Show confirmation
      const status = isGoing ? 'Going' : 'Not Going';
      e.target.textContent = `✓ ${status}`;
    });
  });

  // Exam Permit System
  qs('#generateExamPermit').addEventListener('click', () => {
    qs('#examPermitModal').setAttribute('aria-hidden', 'false');
  });

  qs('#closeExamPermitModal').addEventListener('click', () => {
    qs('#examPermitModal').setAttribute('aria-hidden', 'true');
  });

  // Exam permit generation
  qsa('.permit-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const permitType = e.target.id.replace('Permit', '');
      generateExamPermit(permitType);
    });
  });

  function generateExamPermit(type) {
    const u = getCurrentUser();
    if (!u) return;
    
    const permitContent = `
      <html>
        <head>
          <title>${type} Examination Permit - ${u.name}</title>
          <style>
            body { font-family: Arial, sans-serif; margin: 20px; line-height: 1.6; }
            .header { text-align: center; margin-bottom: 30px; border-bottom: 2px solid #333; padding-bottom: 20px; }
            .header h1 { font-size: 24px; margin: 0; }
            .student-info { display: grid; grid-template-columns: repeat(2, 1fr); gap: 15px; margin-bottom: 20px; }
            .info-item { border: 1px solid #ccc; padding: 10px; }
            .info-label { font-weight: bold; font-size: 12px; color: #666; }
            .info-value { font-size: 14px; margin-top: 5px; }
            .permit-details { background: #f0f0f0; padding: 15px; border-radius: 5px; margin: 20px 0; }
            .signature-section { margin-top: 40px; display: flex; justify-content: space-between; }
            .signature-box { width: 200px; text-align: center; }
            .signature-line { border-bottom: 1px solid #333; height: 40px; margin-bottom: 5px; }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>ICCT COLLEGES</h1>
            <h2>${type} Examination Permit</h2>
            <p>Academic Year 2024-2025</p>
          </div>
          
          <div class="student-info">
            <div class="info-item">
              <div class="info-label">Student Name</div>
              <div class="info-value">${u.name}</div>
            </div>
            <div class="info-item">
              <div class="info-label">Student ID</div>
              <div class="info-value">${u.studentId}</div>
            </div>
            <div class="info-item">
              <div class="info-label">Program</div>
              <div class="info-value">${u.program || 'Bachelor of Science in Computer Science'}</div>
            </div>
            <div class="info-item">
              <div class="info-label">Year Level</div>
              <div class="info-value">${u.yearLevel || '2nd Year'}</div>
            </div>
          </div>
          
          <div class="permit-details">
            <h3>Examination Details</h3>
            <p><strong>Examination Type:</strong> ${type} Examination</p>
            <p><strong>Date:</strong> ${getExamDate(type)}</p>
            <p><strong>Time:</strong> 8:00 AM - 12:00 PM</p>
            <p><strong>Venue:</strong> Main Campus - Examination Hall</p>
            <p><strong>Requirements:</strong> Valid ID, Black Pen, Calculator (if allowed)</p>
          </div>
          
          <div class="signature-section">
            <div class="signature-box">
              <div class="signature-line"></div>
              <p>Student Signature</p>
            </div>
            <div class="signature-box">
              <div class="signature-line"></div>
              <p>Registrar's Signature</p>
            </div>
          </div>
        </body>
      </html>
    `;
    
    const printWindow = window.open('', '_blank');
    printWindow.document.write(permitContent);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
    printWindow.close();
  }

  function getExamDate(type) {
    const dates = {
      'prelim': 'March 15-20, 2024',
      'midterm': 'April 15-20, 2024',
      'final': 'May 15-20, 2024'
    };
    return dates[type] || 'TBA';
  }

  // Print Grades System
  qs('#printGradesBtn').addEventListener('click', () => {
    printGrades();
  });

  function printGrades() {
    const u = getCurrentUser();
    if (!u || !u.grades || u.grades.length === 0) {
      alert('No grades to print');
      return;
    }
    
    const gradesContent = `
      <html>
        <head>
          <title>Academic Grades - ${u.name}</title>
          <style>
            body { font-family: Arial, sans-serif; margin: 20px; line-height: 1.6; }
            .header { text-align: center; margin-bottom: 30px; border-bottom: 2px solid #333; padding-bottom: 20px; }
            .header h1 { font-size: 24px; margin: 0; }
            .student-info { display: grid; grid-template-columns: repeat(3, 1fr); gap: 15px; margin-bottom: 20px; }
            .info-item { border: 1px solid #ccc; padding: 10px; }
            .info-label { font-weight: bold; font-size: 12px; color: #666; }
            .info-value { font-size: 14px; margin-top: 5px; }
            .grades-table { width: 100%; border-collapse: collapse; margin: 20px 0; }
            .grades-table th, .grades-table td { border: 1px solid #333; padding: 8px; text-align: left; }
            .grades-table th { background: #f0f0f0; font-weight: bold; }
            .status-passed { color: #059669; font-weight: bold; }
            .status-failed { color: #dc2626; font-weight: bold; }
            .status-dropped { color: #d97706; font-weight: bold; }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>ICCT COLLEGES</h1>
            <h2>Academic Grades Report</h2>
            <p>Academic Year 2024-2025</p>
          </div>
          
          <div class="student-info">
            <div class="info-item">
              <div class="info-label">Student Name</div>
              <div class="info-value">${u.name}</div>
            </div>
            <div class="info-item">
              <div class="info-label">Student ID</div>
              <div class="info-value">${u.studentId}</div>
            </div>
            <div class="info-item">
              <div class="info-label">Program</div>
              <div class="info-value">${u.program || 'Bachelor of Science in Computer Science'}</div>
            </div>
            <div class="info-item">
              <div class="info-label">Year Level</div>
              <div class="info-value">${u.yearLevel || '2nd Year'}</div>
            </div>
            <div class="info-item">
              <div class="info-label">GPA</div>
              <div class="info-value">${computeGPA(u.grades).toFixed(2)}</div>
            </div>
            <div class="info-item">
              <div class="info-label">Print Date</div>
              <div class="info-value">${new Date().toLocaleDateString()}</div>
            </div>
          </div>
          
          <table class="grades-table">
            <thead>
              <tr>
                <th>Subject</th>
                <th>Professor</th>
                <th>Units</th>
                <th>Prelim</th>
                <th>Midterm</th>
                <th>Final</th>
                <th>Average</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              ${generateGradeRows(u)}
            </tbody>
          </table>
        </body>
      </html>
    `;
    
    const printWindow = window.open('', '_blank');
    printWindow.document.write(gradesContent);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
    printWindow.close();
  }

  function generateGradeRows(u) {
    // Sample grade data for demonstration
    const sampleGrades = [
      { subject: 'CS 101 - Introduction to Computer Science', professor: 'Prof. Maria Santos', units: 3, prelim: 85, midterm: 88, final: 90, average: 87.67, status: 'Passed' },
      { subject: 'MATH 101 - College Algebra', professor: 'Prof. John Rodriguez', units: 3, prelim: 78, midterm: 82, final: 85, average: 81.67, status: 'Passed' },
      { subject: 'ENG 101 - English Communication', professor: 'Prof. Anna Cruz', units: 3, prelim: 92, midterm: 89, final: 91, average: 90.67, status: 'Passed' },
      { subject: 'CS 201 - Data Structures', professor: 'Prof. James Anderson', units: 3, prelim: 75, midterm: 70, final: 65, average: 70.00, status: 'Failed' },
      { subject: 'PHYS 101 - Physics I', professor: 'Prof. Sarah Wilson', units: 4, prelim: 0, midterm: 0, final: 0, average: 0, status: 'Dropped' }
    ];
    
    return sampleGrades.map(grade => `
      <tr>
        <td>${grade.subject}</td>
        <td>${grade.professor}</td>
        <td>${grade.units}</td>
        <td>${grade.prelim}</td>
        <td>${grade.midterm}</td>
        <td>${grade.final}</td>
        <td>${grade.average.toFixed(2)}</td>
        <td class="status-${grade.status.toLowerCase()}">${grade.status}</td>
      </tr>
    `).join('');
  }

  // Profile Courses System
  function updateProfileCourses() {
    const u = getCurrentUser();
    const profileCoursesList = qs('#profileEnrolledCourses');
    
    if (!u || !u.enrolledCourses || u.enrolledCourses.length === 0) {
      profileCoursesList.innerHTML = '<p class="no-courses">No courses enrolled yet.</p>';
      return;
    }
    
    profileCoursesList.innerHTML = u.enrolledCourses.map(course => `
      <div class="profile-course-item">
        <h6>${course.title}</h6>
        <p>${course.professor} • ${course.credits} units • ${course.schedule}</p>
        <p>₱${course.price.toFixed(2)}</p>
      </div>
    `).join('');
  }

  // Installment Payment System
  function updateInstallmentPayments() {
    const u = getCurrentUser();
    const installmentOptions = qs('#installmentOptions');
    
    if (!u || !u.enrolledCourses || u.enrolledCourses.length === 0) {
      installmentOptions.innerHTML = '<p class="muted">No enrolled courses for installment payment.</p>';
      return;
    }
    
    const totalTuition = u.enrolledCourses.reduce((sum, course) => sum + course.price, 0);
    const installmentAmount = totalTuition / 4;
    
    installmentOptions.innerHTML = `
      <div class="installment-option">
        <h6>1st Installment</h6>
        <div class="installment-amount">₱${installmentAmount.toFixed(2)}</div>
        <div class="installment-due">Due: March 15, 2024</div>
        <button class="payment-btn installment-payment" data-amount="${installmentAmount}" data-desc="1st Installment">
          <div class="payment-icon">1️⃣</div>
          <div class="payment-info">
            <div class="payment-title">Pay 1st Installment</div>
            <div class="payment-amount">₱${installmentAmount.toFixed(2)}</div>
          </div>
        </button>
      </div>
      <div class="installment-option">
        <h6>2nd Installment</h6>
        <div class="installment-amount">₱${installmentAmount.toFixed(2)}</div>
        <div class="installment-due">Due: April 15, 2024</div>
        <button class="payment-btn installment-payment" data-amount="${installmentAmount}" data-desc="2nd Installment">
          <div class="payment-icon">2️⃣</div>
          <div class="payment-info">
            <div class="payment-title">Pay 2nd Installment</div>
            <div class="payment-amount">₱${installmentAmount.toFixed(2)}</div>
          </div>
        </button>
      </div>
      <div class="installment-option">
        <h6>3rd Installment</h6>
        <div class="installment-amount">₱${installmentAmount.toFixed(2)}</div>
        <div class="installment-due">Due: May 15, 2024</div>
        <button class="payment-btn installment-payment" data-amount="${installmentAmount}" data-desc="3rd Installment">
          <div class="payment-icon">3️⃣</div>
          <div class="payment-info">
            <div class="payment-title">Pay 3rd Installment</div>
            <div class="payment-amount">₱${installmentAmount.toFixed(2)}</div>
          </div>
        </button>
      </div>
      <div class="installment-option">
        <h6>4th Installment</h6>
        <div class="installment-amount">₱${installmentAmount.toFixed(2)}</div>
        <div class="installment-due">Due: June 15, 2024</div>
        <button class="payment-btn installment-payment" data-amount="${installmentAmount}" data-desc="4th Installment">
          <div class="payment-icon">4️⃣</div>
          <div class="payment-info">
            <div class="payment-title">Pay 4th Installment</div>
            <div class="payment-amount">₱${installmentAmount.toFixed(2)}</div>
          </div>
        </button>
      </div>
    `;
    
    // Add installment payment event listeners
    qsa('.installment-payment').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const amount = parseFloat(e.target.dataset.amount);
        const description = e.target.dataset.desc;
        processInstallmentPayment(amount, description);
      });
    });
  }

  function processInstallmentPayment(amount, description) {
    const u = getCurrentUser();
    if (!u || !u.account) return;
    
    // Check if user has sufficient balance
    if (u.account.balance < amount) {
      alert('Insufficient funds to pay installment.');
      return;
    }
    
    // Create installment transaction
    const installmentTransaction = {
      id: Date.now(),
      type: 'withdrawal',
      amount: amount,
      description: description,
      date: new Date().toISOString(),
      balance: u.account.balance - amount,
      category: 'installment'
    };
    
    // Update user account
    u.account.balance -= amount;
    u.account.transactions.push(installmentTransaction);
    
    updateUser(u);
    
    // Show success message
    qs('#transactionMsg').textContent = `${description} of ₱${amount.toFixed(2)} paid successfully!`;
    qs('#transactionMsg').style.background = '#f0f9ff';
    qs('#transactionMsg').style.color = '#0369a1';
    qs('#transactionMsg').style.border = '1px solid #bae6fd';
    setTimeout(() => {
      qs('#transactionMsg').textContent = '';
      qs('#transactionMsg').style.background = '';
      qs('#transactionMsg').style.color = '';
      qs('#transactionMsg').style.border = '';
    }, 5000);
    
    // Refresh displays
    renderLedger();
    updateInstallmentPayments();
  }

  // Update payment options based on enrollment
  function updatePaymentOptions() {
    const u = getCurrentUser();
    const paymentType = qs('input[name="paymentType"]:checked')?.value || 'full';
    
    if (paymentType === 'installment') {
      updateInstallmentPayments();
    } else {
      updateTuitionPaymentOptions();
    }
  }

  // Add event listeners for payment type changes
  qsa('input[name="paymentType"]').forEach(radio => {
    radio.addEventListener('change', updatePaymentOptions);
  });

  // Update all displays when user changes
  function updateAllDisplays() {
    updateDashboardOverview();
    updateProfileCourses();
    updatePaymentOptions();
  }

  // on load
  loginStateChanged();
  updateAllDisplays();
})();
