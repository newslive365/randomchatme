(function () {
  if (sessionStorage.getItem('rc_agreed') !== '1') {
    window.location.href = 'index.html';
    return;
  }
  const interest = sessionStorage.getItem('rc_interest') || '';

  const statusText = document.getElementById('statusText');
  const messagesEl = document.getElementById('messages');
  const composer = document.getElementById('composer');
  const msgInput = document.getElementById('msgInput');
  const skipBtn = document.getElementById('skipBtn');
  const reportBtn = document.getElementById('reportBtn');

  const reportModal = document.getElementById('reportModal');
  const reportReason = document.getElementById('reportReason');
  const reportCancel = document.getElementById('reportCancel');
  const reportSend = document.getElementById('reportSend');

  function addMessage(text, cls) {
    const div = document.createElement('div');
    div.className = 'msg ' + cls;
    div.textContent = text;
    messagesEl.appendChild(div);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function setStatus(text) {
    statusText.textContent = text;
  }

  const socket = io(BACKEND_URL, { transports: ['websocket', 'polling'] });

  socket.on('connect', () => {
    setStatus('Dhund rahe hain…');
    socket.emit('find-partner', { interest });
  });

  socket.on('connect_error', () => {
    setStatus('Connect nahi ho paya. Thodi der me try karo.');
  });

  socket.on('status', ({ state }) => {
    if (state === 'waiting') {
      setStatus('Partner dhund rahe hain…');
      addMessage('Waiting for a stranger…', 'sys');
    } else if (state === 'matched') {
      setStatus('Stranger se connect ho gaya');
      addMessage('Connected — say hi!', 'sys');
    } else if (state === 'partner_left') {
      setStatus('Stranger chala gaya');
      addMessage('Stranger has disconnected.', 'sys');
      socket.emit('find-partner', { interest });
    } else if (state === 'left') {
      setStatus('Dhund rahe hain…');
      messagesEl.innerHTML = '';
      socket.emit('find-partner', { interest });
    } else if (state === 'banned') {
      setStatus('Ye account/device banned hai');
      addMessage('You are banned from this service.', 'sys');
    } else if (state === 'rate_limited') {
      addMessage('Thoda slow karo — bahut fast bhej rahe ho.', 'sys');
    } else if (state === 'blocked') {
      addMessage('Message blocked (rules ke against hai).', 'sys');
    } else if (state === 'reported') {
      addMessage('Report bhej diya gaya. Dhanyavaad.', 'sys');
    }
  });

  socket.on('message', ({ text }) => {
    addMessage(text, 'them');
  });

  composer.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = msgInput.value.trim();
    if (!text) return;
    socket.emit('message', text);
    addMessage(text, 'me');
    msgInput.value = '';
  });

  skipBtn.addEventListener('click', () => {
    socket.emit('skip');
  });

  reportBtn.addEventListener('click', () => {
    reportModal.classList.remove('hidden');
  });
  reportCancel.addEventListener('click', () => {
    reportModal.classList.add('hidden');
  });
  reportSend.addEventListener('click', () => {
    socket.emit('report', { reason: reportReason.value.trim() });
    reportModal.classList.add('hidden');
    reportReason.value = '';
  });
})();
