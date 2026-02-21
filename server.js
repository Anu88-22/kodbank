const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = 3000;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

// In-Memory Database with Sample Data
let users = [
    {
        name: 'Omkar',
        email: 'omakar@1234',
        password: '123456',
        balance: 50000
    },
    {
        name: 'Abaya',
        email: 'abaya@3456',
        password: '321456',
        balance: 60000
    }
];

// Helper Function: Find User by Email
function findUser(email) {
    return users.find(user => user.email === email);
}

// Routes

// 1. Register User
app.post('/api/register', (req, res) => {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
        return res.status(400).json({ message: 'All fields are required.' });
    }

    if (findUser(email)) {
        return res.status(400).json({ message: 'User already exists.' });
    }

    const newUser = {
        name,
        email,
        password,
        balance: 0 // New users start with 0 balance
    };

    users.push(newUser);
    res.status(201).json({ message: 'Registration successful.' });
});

// 2. Login User
app.post('/api/login', (req, res) => {
    const { email, password } = req.body;

    const user = findUser(email);

    if (!user || user.password !== password) {
        return res.status(401).json({ message: 'Invalid credentials.' });
    }

    // In a real app, successful login would generate a token.
    // Here we just return user details (excluding password)
    res.json({
        message: 'Login successful.',
        user: {
            name: user.name,
            email: user.email,
            balance: user.balance
        }
    });
});

// 3. Get User Balance
app.post('/api/balance', (req, res) => {
    // Expecting email in body to identify user (since no authentic token in this simple demo)
    const { email } = req.body;
    const user = findUser(email);

    if (!user) {
        return res.status(404).json({ message: 'User not found.' });
    }

    res.json({ balance: user.balance });
});

// 4. Money Transfer
app.post('/api/transfer', (req, res) => {
    const { senderEmail, receiverEmail, amount } = req.body;

    const sender = findUser(senderEmail);
    const receiver = findUser(receiverEmail);

    if (!sender) {
        return res.status(404).json({ message: 'Sender not found.' });
    }

    if (!receiver) {
        return res.status(404).json({ message: 'Receiver email not registered.' });
    }

    if (senderEmail === receiverEmail) {
        return res.status(400).json({ message: 'Cannot transfer money to self.' });
    }

    const transferAmount = parseFloat(amount);

    if (isNaN(transferAmount) || transferAmount <= 0) {
        return res.status(400).json({ message: 'Invalid amount.' });
    }

    if (sender.balance < transferAmount) {
        return res.status(400).json({ message: 'Insufficient balance.' });
    }

    // Perform Transfer
    sender.balance -= transferAmount;
    receiver.balance += transferAmount;

    res.json({
        message: 'Transfer successful!',
        newBalance: sender.balance
    });
});

const SYSTEM_MSG = "You are a helpful and friendly KodBank banking assistant. Help users with banking queries, money transfers, and general financial questions. Keep answers concise and clear.";

// 5a. Wake-up endpoint — pre-warms the HF Space
app.get('/api/chat/wake', async (req, res) => {
    try {
        await fetch('https://anua24412-ai.hf.space/');
        res.json({ status: 'ping_sent' });
    } catch (e) {
        res.json({ status: 'error', message: e.message });
    }
});

/**
 * Robustly reads Gradio SSE stream.
 * Ignores 'event: error, data: null' which often happens on cold starts.
 */
async function getGradioResponse(message) {
    const GRADIO_URL = 'https://anua24412-ai.hf.space/gradio_api/call/respond';

    // Step 1: Init
    const initRes = await fetch(GRADIO_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: [message, SYSTEM_MSG, 512, 0.7, 0.95] })
    });

    if (!initRes.ok) throw new Error(`Init failed: ${initRes.status}`);
    const { event_id } = await initRes.json();
    if (!event_id) throw new Error('No event_id');

    // Step 2: Stream
    const streamRes = await fetch(`${GRADIO_URL}/${event_id}`);
    if (!streamRes.ok || !streamRes.body) throw new Error('Stream failed');

    const reader = streamRes.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let retryCount = 0;

    while (retryCount < 50) { // Limit iterations
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split('\n\n');
        buffer = blocks.pop();

        for (const block of blocks) {
            let eventType = '';
            let dataLine = '';
            const lines = block.split('\n');
            for (const line of lines) {
                if (line.startsWith('event:')) eventType = line.replace('event:', '').trim();
                if (line.startsWith('data:')) dataLine = line.replace('data:', '').trim();
            }

            if (eventType === 'complete' && dataLine) {
                const parsed = JSON.parse(dataLine);
                return Array.isArray(parsed) ? String(parsed[0]) : String(parsed);
            }

            // Log for debugging (optional)
            if (eventType && eventType !== 'heartbeat') {
                console.log(`[Chat] Gradio Event: ${eventType}`);
            }
        }
    }
    return null;
}

// 5b. Chat proxy
app.post('/api/chat', async (req, res) => {
    const { message } = req.body;
    if (!message) return res.status(400).json({ reply: 'Please enter a message.' });

    // 1. Instant local responses for common greetings
    const lowerMsg = message.toLowerCase().trim();
    if (['hi', 'hello', 'hey', 'hi there', 'hallo'].includes(lowerMsg)) {
        return res.json({ reply: "Hello! I'm your KodBank banking assistant. How can I help you with your account today?" });
    }
    if (['who are you', 'what are you'].includes(lowerMsg)) {
        return res.json({ reply: "I am the KodBank AI assistant. I can help you check your balance, transfer money, or answer general banking questions." });
    }

    const MAX_RETRIES = 12; // 12 attempts * 15s = 180 seconds total wait
    let lastError = null;

    // Wake up the space
    fetch('https://anua24412-ai.hf.space/').catch(() => null);

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        try {
            console.log(`[Chat] Attempt ${attempt}/${MAX_RETRIES} for: "${message.substring(0, 20)}..."`);

            // Correct order based on app.py: [message, history, system_message, max, temp, top_p]
            const GRADIO_URL = 'https://anua24412-ai.hf.space/gradio_api/call/respond';
            const initRes = await fetch(GRADIO_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                    'Referer': 'https://anua24412-ai.hf.space/',
                    'Origin': 'https://anua24412-ai.hf.space'
                },
                body: JSON.stringify({ data: [message, [], SYSTEM_MSG, 512, 0.7, 0.95] })
            });

            if (!initRes.ok) {
                console.warn(`[Chat] Init failed (${initRes.status}). Retrying...`);
                await new Promise(r => setTimeout(r, 15000));
                continue;
            }

            const { event_id } = await initRes.json();
            if (!event_id) throw new Error('No event_id');

            const streamRes = await fetch(`${GRADIO_URL}/${event_id}`, {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                    'Referer': 'https://anua24412-ai.hf.space/',
                    'Origin': 'https://anua24412-ai.hf.space'
                }
            });
            if (!streamRes.ok || !streamRes.body) throw new Error('Stream failed');

            const reader = streamRes.body.getReader();
            const decoder = new TextDecoder();
            let buffer = '';
            let reply = null;

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;

                buffer += decoder.decode(value, { stream: true });
                const blocks = buffer.split('\n\n');
                buffer = blocks.pop();

                for (const block of blocks) {
                    let eventType = '', dataLine = '';
                    const lines = block.split('\n');
                    for (const line of lines) {
                        if (line.startsWith('event:')) eventType = line.replace('event:', '').trim();
                        if (line.startsWith('data:')) dataLine = line.replace('data:', '').trim();
                    }

                    if (eventType === 'complete' && dataLine) {
                        const parsed = JSON.parse(dataLine);
                        reply = Array.isArray(parsed) ? String(parsed[0]) : String(parsed);
                        break;
                    }
                    if (eventType === 'error') {
                        console.error(`[Chat] Gradio Event error: ${dataLine}`);
                        throw new Error(`Gradio Error: ${dataLine}`);
                    }
                }
                if (reply) break;
            }

            if (reply) {
                console.log(`[Chat] Success! Attempt ${attempt}`);
                return res.json({ reply });
            }

            await new Promise(r => setTimeout(r, 15000));

        } catch (error) {
            lastError = error;
            console.warn(`[Chat] Attempt ${attempt} error: ${error.message}`);
            await new Promise(r => setTimeout(r, 15000));
        }
    }

    console.error(`[Chat] All attempts failed.`, lastError?.message);
    res.json({ sleeping: true, reply: '' });
});

// Serve Frontend
app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
