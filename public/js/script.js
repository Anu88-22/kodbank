document.addEventListener('DOMContentLoaded', () => {
    // API Base URL
    const API_URL = 'http://localhost:3000/api';

    // Elements - Login
    const loginForm = document.getElementById('loginForm');

    // Elements - Register
    const registerForm = document.getElementById('registerForm');

    // Elements - Dashboard
    const welcomeMsg = document.getElementById('welcomeMsg');
    const balanceDisplay = document.getElementById('balanceDisplay');
    const checkBalanceBtn = document.getElementById('checkBalanceBtn');
    const transferForm = document.getElementById('transferForm');
    const transferMsg = document.getElementById('transferMsg');
    const logoutBtn = document.getElementById('logoutBtn');

    // Utility: Show Message
    function showMessage(element, message, isError = false) {
        if (!element) return;
        element.textContent = message;
        element.className = isError ? 'message error' : 'message success';
        setTimeout(() => {
            element.textContent = '';
            element.className = 'message';
        }, 5000);
    }

    // --- LOGIN LOGIC ---
    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = document.getElementById('email').value;
            const password = document.getElementById('password').value;

            try {
                const response = await fetch(`${API_URL}/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email, password })
                });

                const data = await response.json();

                if (response.ok) {
                    // Store user info in localStorage
                    localStorage.setItem('user', JSON.stringify(data.user)); // In real app, store token
                    window.location.href = 'dashboard.html';
                } else {
                    alert(data.message || 'Login failed');
                }
            } catch (error) {
                console.error('Error:', error);
                alert('An error occurred. Please try again.');
            }
        });
    }

    // --- REGISTER LOGIC ---
    if (registerForm) {
        registerForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const name = document.getElementById('name').value;
            const email = document.getElementById('email').value;
            const password = document.getElementById('password').value;

            try {
                const response = await fetch(`${API_URL}/register`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name, email, password })
                });

                const data = await response.json();

                if (response.ok) {
                    alert('Registration successful! Please login.');
                    window.location.href = 'index.html';
                } else {
                    alert(data.message || 'Registration failed');
                }
            } catch (error) {
                console.error('Error:', error);
                alert('An error occurred. Please try again.');
            }
        });
    }

    // --- DASHBOARD LOGIC ---
    if (welcomeMsg) { // Only run on dashboard
        const user = JSON.parse(localStorage.getItem('user'));

        if (!user) {
            window.location.href = 'index.html'; // Redirect if not logged in
            return;
        }

        welcomeMsg.textContent = `Welcome, ${user.name}!`;

        // Check Balance
        if (checkBalanceBtn) {
            checkBalanceBtn.addEventListener('click', async () => {
                try {
                    const response = await fetch(`${API_URL}/balance`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ email: user.email })
                    });

                    const data = await response.json();

                    if (response.ok) {
                        balanceDisplay.textContent = `$${data.balance}`;
                        balanceDisplay.style.display = 'block';
                    } else {
                        alert('Could not fetch balance.');
                    }
                } catch (error) {
                    console.error('Error:', error);
                }
            });
        }

        // Money Transfer
        if (transferForm) {
            transferForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const receiverEmail = document.getElementById('receiverEmail').value;
                const amount = document.getElementById('amount').value;

                try {
                    const response = await fetch(`${API_URL}/transfer`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            senderEmail: user.email,
                            receiverEmail,
                            amount
                        })
                    });

                    const data = await response.json();

                    if (response.ok) {
                        showMessage(transferMsg, `Transfer Successful! New Balance: $${data.newBalance}`);
                        // Update local balance display if visible
                        if (balanceDisplay.style.display === 'block') {
                            balanceDisplay.textContent = `$${data.newBalance}`;
                        }
                        transferForm.reset();
                    } else {
                        showMessage(transferMsg, data.message || 'Transfer failed', true);
                    }
                } catch (error) {
                    console.error('Error:', error);
                    showMessage(transferMsg, 'An error occurred.', true);
                }
            });
        }

        // Logout
        if (logoutBtn) {
            logoutBtn.addEventListener('click', () => {
                localStorage.removeItem('user');
                window.location.href = 'index.html';
            });
        }

        // --- CHATBOT LOGIC ---
        const chatToggle = document.getElementById('chatbotToggle');
        const chatPanel = document.getElementById('chatbotPanel');
        const chatClose = document.getElementById('chatbotClose');
        const chatInput = document.getElementById('chatbotInput');
        const chatSendBtn = document.getElementById('chatbotSend');
        const chatMessages = document.getElementById('chatbotMessages');

        if (chatToggle && chatPanel) {

            // Send message
            function sendMessage() {
                const text = chatInput.value.trim();
                if (!text) return;

                // Show user message
                appendMessage(text, 'user');
                chatInput.value = '';

                // Show typing indicator
                const typingEl = showTyping();

                // Call API
                fetch(`${API_URL}/chat`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ message: text })
                })
                    .then(res => res.json())
                    .then(data => {
                        removeTyping(typingEl);
                        if (data.sleeping) {
                            appendWakeUpMessage();
                        } else {
                            appendMessage(data.reply || 'Sorry, I could not respond.', 'bot');
                        }
                    })
                    .catch(() => {
                        removeTyping(typingEl);
                        appendMessage('Connection error. Please try again.', 'bot');
                    });
            }

            // Pre-warm the HF Space when chat panel opens
            function wakeSpace() {
                fetch(`${API_URL}/chat/wake`).catch(() => { });
            }

            // Toggle panel
            chatToggle.addEventListener('click', () => {
                chatPanel.classList.toggle('open');
                if (chatPanel.classList.contains('open')) {
                    chatInput.focus();
                    wakeSpace(); // Ping the space to keep it alive
                }
            });

            chatClose.addEventListener('click', () => {
                chatPanel.classList.remove('open');
            });

            chatSendBtn.addEventListener('click', sendMessage);
            chatInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') sendMessage();
            });

            function appendMessage(text, sender) {
                const msgDiv = document.createElement('div');
                msgDiv.className = `chat-message ${sender === 'user' ? 'user-message' : 'bot-message'}`;
                msgDiv.innerHTML = `<div class="message-bubble">${escapeHtml(text)}</div>`;
                chatMessages.appendChild(msgDiv);
                chatMessages.scrollTop = chatMessages.scrollHeight;
            }

            function showTyping() {
                const el = document.createElement('div');
                el.className = 'chat-message bot-message';
                el.innerHTML = `
                    <div class="message-bubble">
                        <div class="typing-indicator"><span></span><span></span><span></span></div>
                        <div class="typing-status" style="font-size:0.75rem; opacity:0.7; margin-top:4px">Waking up assistant...</div>
                    </div>`;
                chatMessages.appendChild(el);
                chatMessages.scrollTop = chatMessages.scrollHeight;
                return el;
            }

            function removeTyping(el) {
                if (el && el.parentNode) el.parentNode.removeChild(el);
            }

            function appendWakeUpMessage() {
                const msgDiv = document.createElement('div');
                msgDiv.className = 'chat-message bot-message';
                msgDiv.innerHTML = `<div class="message-bubble" style="line-height:1.8">
                    🌙 <strong>Assistant is warming up!</strong><br>
                    The AI is on a free server that sleeps when idle.<br>
                    <a href="https://anua24412-ai.hf.space" target="_blank" style="color:#00dbde">Click here to wake it up</a>, then send your message again in ~30 seconds.
                </div>`;
                chatMessages.appendChild(msgDiv);
                chatMessages.scrollTop = chatMessages.scrollHeight;
            }

            function escapeHtml(str) {
                const div = document.createElement('div');
                div.textContent = str;
                return div.innerHTML;
            }
        }
    }
});
