// Shared browser logic for the home, account, and chat pages.
const page = document.body.dataset.page;

async function apiRequest(url, options) {
  const response = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...(options && options.headers),
      ...(options && options.body ? { 'Content-Type': 'application/json' } : {})
    }
  });

  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error('The server returned an unexpected response. Please try again.');
  }
  if (!response.ok || !result.success) {
    throw new Error(result.error && result.error.message
      ? result.error.message
      : 'Something went wrong. Please try again.');
  }
  return result.data;
}

function showFormMessage(element, message, isError) {
  element.textContent = message;
  element.classList.toggle('is-error', Boolean(isError));
  element.classList.toggle('is-success', Boolean(message) && !isError);
}

async function initializeHome() {
  try {
    await apiRequest('/api/auth/me');
    window.location.replace('/chat.html');
  } catch (error) {
    // Visitors without a session should remain on the public landing page.
  }
}

function initializeLogin() {
  const form = document.getElementById('login-form');
  const message = document.getElementById('form-message');
  const button = form.querySelector('button[type="submit"]');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showFormMessage(message, '', false);
    button.disabled = true;
    button.textContent = 'Logging in...';
    const formData = new FormData(form);

    try {
      await apiRequest('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: formData.get('email'),
          password: formData.get('password')
        })
      });
      window.location.assign('/chat.html');
    } catch (error) {
      showFormMessage(message, error.message, true);
      button.disabled = false;
      button.textContent = 'Log in →';
    }
  });
}

function initializeRegister() {
  const form = document.getElementById('register-form');
  const message = document.getElementById('form-message');
  const button = form.querySelector('button[type="submit"]');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showFormMessage(message, '', false);
    button.disabled = true;
    button.textContent = 'Creating account...';
    const formData = new FormData(form);

    try {
      await apiRequest('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: formData.get('name'),
          email: formData.get('email'),
          password: formData.get('password')
        })
      });
      window.location.assign('/chat.html');
    } catch (error) {
      showFormMessage(message, error.message, true);
      button.disabled = false;
      button.textContent = 'Create account →';
    }
  });
}

const chatState = {
  activeChatId: null,
  sending: false
};

function createMessageBubble(message) {
  const row = document.createElement('article');
  row.className = `message-row ${message.role === 'user' ? 'message-user' : 'message-assistant'}`;

  const avatar = document.createElement('div');
  avatar.className = `message-avatar ${message.role === 'user' ? 'message-avatar-user' : ''}`;
  avatar.textContent = message.role === 'user' ? 'Y' : '✦';

  const body = document.createElement('div');
  body.className = 'message-body';
  const label = document.createElement('div');
  label.className = 'message-author';
  label.textContent = message.role === 'user' ? 'You' : 'Nova';

  const content = document.createElement('p');
  content.className = 'message-content';
  content.textContent = message.content;
  body.append(label, content);
  row.append(avatar, body);
  return row;
}

function renderMessages(messages) {
  const list = document.getElementById('message-list');
  const welcome = document.getElementById('welcome-state');
  list.replaceChildren();
  welcome.hidden = messages.length > 0;
  for (const message of messages) {
    list.append(createMessageBubble(message));
  }
  list.scrollTop = list.scrollHeight;
}

function setCurrentChatLabel(title) {
  document.getElementById('current-chat-label').textContent = title || 'New conversation';
}

function closeMobileSidebar() {
  document.getElementById('sidebar').classList.remove('sidebar-open');
  document.getElementById('sidebar-backdrop').classList.remove('backdrop-visible');
}

async function refreshChatList() {
  const list = document.getElementById('chat-list');
  const status = document.getElementById('sidebar-message');
  list.replaceChildren();
  status.textContent = '';

  try {
    const data = await apiRequest('/api/chats');
    if (data.chats.length === 0) {
      status.textContent = 'Your conversations will appear here.';
      return;
    }

    for (const chat of data.chats) {
      const row = document.createElement('div');
      row.className = `history-item${chat._id === chatState.activeChatId ? ' history-item-active' : ''}`;

      const openButton = document.createElement('button');
      openButton.type = 'button';
      openButton.className = 'history-open';
      openButton.textContent = chat.title || 'New conversation';
      openButton.title = chat.title || 'New conversation';
      openButton.addEventListener('click', () => openChat(chat._id));

      const deleteButton = document.createElement('button');
      deleteButton.type = 'button';
      deleteButton.className = 'history-delete';
      deleteButton.textContent = '×';
      deleteButton.setAttribute('aria-label', `Delete ${chat.title || 'conversation'}`);
      deleteButton.title = 'Delete conversation';
      deleteButton.addEventListener('click', () => deleteChat(chat._id));

      row.append(openButton, deleteButton);
      list.append(row);
    }
  } catch (error) {
    status.textContent = error.message;
  }
}

async function openChat(chatId) {
  const list = document.getElementById('message-list');
  list.replaceChildren();
  document.getElementById('welcome-state').hidden = true;
  try {
    const data = await apiRequest(`/api/chats/${encodeURIComponent(chatId)}`);
    chatState.activeChatId = data.chat._id;
    setCurrentChatLabel(data.chat.title);
    renderMessages(data.chat.messages);
    await refreshChatList();
    closeMobileSidebar();
  } catch (error) {
    list.replaceChildren();
    document.getElementById('welcome-state').hidden = false;
    document.getElementById('sidebar-message').textContent = error.message;
  }
}

async function createNewChat() {
  try {
    const data = await apiRequest('/api/chats', { method: 'POST', body: '{}' });
    chatState.activeChatId = data.chat._id;
    setCurrentChatLabel(data.chat.title);
    renderMessages([]);
    await refreshChatList();
    closeMobileSidebar();
    document.getElementById('message-input').focus();
  } catch (error) {
    document.getElementById('sidebar-message').textContent = error.message;
  }
}

async function deleteChat(chatId) {
  if (!window.confirm('Delete this conversation? This cannot be undone.')) {
    return;
  }
  try {
    await apiRequest(`/api/chats/${encodeURIComponent(chatId)}`, { method: 'DELETE' });
    if (chatState.activeChatId === chatId) {
      chatState.activeChatId = null;
      setCurrentChatLabel('New conversation');
      renderMessages([]);
    }
    await refreshChatList();
  } catch (error) {
    document.getElementById('sidebar-message').textContent = error.message;
  }
}

function showTypingIndicator() {
  const row = document.createElement('div');
  row.id = 'typing-indicator';
  row.className = 'message-row message-assistant';
  const avatar = document.createElement('div');
  avatar.className = 'message-avatar';
  avatar.textContent = '✦';
  const content = document.createElement('div');
  content.className = 'typing-dots';
  content.setAttribute('aria-label', 'Nova is responding');
  for (let index = 0; index < 3; index += 1) {
    content.append(document.createElement('span'));
  }
  row.append(avatar, content);
  document.getElementById('message-list').append(row);
  row.scrollIntoView({ block: 'end', behavior: 'smooth' });
}

async function sendMessage(message) {
  if (chatState.sending || !message.trim()) {
    return;
  }
  chatState.sending = true;
  const input = document.getElementById('message-input');
  const button = document.getElementById('send-button');
  button.disabled = true;
  input.disabled = true;

  try {
    if (!chatState.activeChatId) {
      const newChat = await apiRequest('/api/chats', { method: 'POST', body: '{}' });
      chatState.activeChatId = newChat.chat._id;
    }

    const messageList = document.getElementById('message-list');
    document.getElementById('welcome-state').hidden = true;
    messageList.append(createMessageBubble({ role: 'user', content: message }));
    showTypingIndicator();

    const data = await apiRequest(
      `/api/chats/${encodeURIComponent(chatState.activeChatId)}/message`,
      { method: 'POST', body: JSON.stringify({ message }) }
    );
    if (data.demoMode) {
      document.getElementById('demo-banner').hidden = false;
    }
    chatState.activeChatId = data.chat._id;
    setCurrentChatLabel(data.chat.title);
    renderMessages(data.chat.messages);
    input.value = '';
    resizeMessageInput();
    await refreshChatList();
  } catch (error) {
    const indicator = document.getElementById('typing-indicator');
    if (indicator) {
      indicator.remove();
    }
    if (chatState.activeChatId) {
      try {
        const saved = await apiRequest(`/api/chats/${encodeURIComponent(chatState.activeChatId)}`);
        setCurrentChatLabel(saved.chat.title);
        renderMessages(saved.chat.messages);
        await refreshChatList();
      } catch (refreshError) {
        renderMessages([]);
      }
    }
    const messageList = document.getElementById('message-list');
    const errorNote = document.createElement('p');
    errorNote.className = 'inline-error';
    errorNote.setAttribute('role', 'alert');
    errorNote.textContent = `${error.message} You can try sending your message again.`;
    messageList.append(errorNote);
  } finally {
    chatState.sending = false;
    button.disabled = false;
    input.disabled = false;
    input.focus();
  }
}

function resizeMessageInput() {
  const input = document.getElementById('message-input');
  input.style.height = 'auto';
  input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
}

async function initializeChat() {
  try {
    const data = await apiRequest('/api/auth/me');
    const user = data.user;
    document.getElementById('user-name').textContent = user.name;
    document.getElementById('user-email').textContent = user.email;
    document.getElementById('user-avatar').textContent = user.name.trim().charAt(0).toUpperCase();
    await refreshChatList();
  } catch (error) {
    window.location.replace('/login.html');
    return;
  }

  document.getElementById('new-chat-button').addEventListener('click', createNewChat);
  document.getElementById('logout-button').addEventListener('click', async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST', body: '{}' });
    } finally {
      window.location.assign('/login.html');
    }
  });

  document.getElementById('message-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = document.getElementById('message-input');
    const message = input.value.trim();
    if (message) {
      await sendMessage(message);
    }
  });

  document.getElementById('message-input').addEventListener('input', resizeMessageInput);
  document.getElementById('message-input').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      document.getElementById('message-form').requestSubmit();
    }
  });

  document.querySelectorAll('[data-suggestion]').forEach((button) => {
    button.addEventListener('click', () => {
      const input = document.getElementById('message-input');
      input.value = button.dataset.suggestion;
      input.focus();
      resizeMessageInput();
    });
  });

  document.getElementById('sidebar-toggle').addEventListener('click', () => {
    document.getElementById('sidebar').classList.add('sidebar-open');
    document.getElementById('sidebar-backdrop').classList.add('backdrop-visible');
  });
  document.getElementById('sidebar-backdrop').addEventListener('click', closeMobileSidebar);
}

if (page === 'home') initializeHome();
if (page === 'login') initializeLogin();
if (page === 'register') initializeRegister();
if (page === 'chat') initializeChat();
