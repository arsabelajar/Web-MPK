/**
 * Data Management & Backend API Handler (Realtime SSE + SQLite Backend)
 * MPK MAN 1 JEMBER Aspirasi System + Secure Auth Store
 */

class AspirasiStore {
  constructor() {
    this.items = [];
    this.eventSource = null;
    this.listeners = [];
    this.lastError = null;
  }

  onChange(callback) {
    if (typeof callback === 'function') {
      this.listeners.push(callback);
    }
  }

  notifyListeners(eventInfo = {}) {
    this.listeners.forEach(cb => {
      try {
        cb(eventInfo);
      } catch (e) {
        console.error('Listener error:', e);
      }
    });
  }

  async fetchAll() {
    this.lastError = null;
    try {
      const res = await fetch('/api/aspirasi', { cache: 'no-store' });
      if (!res.ok) throw new Error('Gagal memuat data aspirasi dari server.');
      const data = await res.json();
      this.items = Array.isArray(data.items) ? data.items : [];
      return this.items;
    } catch (e) {
      console.error('Gagal mengambil data dari server:', e);
      this.lastError = e.message || 'Tidak dapat terhubung ke server aspirasi.';
      return this.items;
    }
  }

  getAll() {
    return this.items;
  }

  async addQuestion(questionText, category = "Umum", authorName = "") {
    const res = await fetch('/api/aspirasi', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: questionText.trim(),
        category: category || "Umum",
        authorName: authorName.trim() || "Anonim"
      })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Gagal mengirim aspirasi');
    }
    await this.fetchAll();
    this.notifyListeners({ type: 'local_add', item: data.item });
    return data.item;
  }

  async answerQuestion(id, answerText, status = "answered", answeredBy = "Pengurus MPK MAN 1 Jember") {
    const res = await fetch(`/api/aspirasi/${encodeURIComponent(id)}/answer`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        answerText: answerText.trim(),
        status: status,
        answeredBy: answeredBy.trim()
      })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Gagal menyimpan jawaban');
    }
    await this.fetchAll();
    this.notifyListeners({ type: 'local_answer', item: data.item });
    return data.item;
  }

  async upvote(id) {
    const res = await fetch(`/api/aspirasi/${encodeURIComponent(id)}/upvote`, {
      method: 'POST'
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Gagal mendukung aspirasi');
    }
    const target = this.items.find(i => i.id === id);
    if (target) target.upvotes = data.upvotes;
    this.notifyListeners({ type: 'local_upvote', id });
    return data.upvotes;
  }

  async deleteQuestion(id) {
    const res = await fetch(`/api/aspirasi/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'same-origin'
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Gagal menghapus aspirasi');
    }
    await this.fetchAll();
    this.notifyListeners({ type: 'local_delete', id });
    return true;
  }

  async resetToDefault() {
    const res = await fetch('/api/admin/reset', {
      method: 'POST',
      credentials: 'same-origin'
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Gagal mereset data');
    }
    await this.fetchAll();
    this.notifyListeners({ type: 'local_reset' });
    return this.items;
  }

  async exportAll() {
    const res = await fetch('/api/admin/export', {
      credentials: 'same-origin',
      cache: 'no-store'
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Gagal mengekspor data');
    }
    return data.items || [];
  }

  getStats() {
    const items = this.items || [];
    const total = items.length;
    const answered = items.filter(item => item.status === 'answered').length;
    const inReview = items.filter(item => item.status === 'in_review').length;
    const pending = items.filter(item => item.status === 'pending').length;
    const percentage = total > 0 ? Math.round((answered / total) * 100) : 0;

    return { total, answered, inReview, pending, percentage };
  }

  subscribeRealtime() {
    if (this.eventSource) {
      this.eventSource.close();
    }

    this.eventSource = new EventSource('/api/events');

    this.eventSource.addEventListener('update', async (event) => {
      try {
        const info = JSON.parse(event.data || '{}');
        await this.fetchAll();
        this.notifyListeners(info);
      } catch (e) {
        console.error('Error processing SSE update:', e);
      }
    });

    this.eventSource.onerror = () => {
      // EventSource automatically reconnects; fallback refresh after short delay
      setTimeout(() => {
        if (this.eventSource && this.eventSource.readyState === EventSource.CLOSED) {
          this.subscribeRealtime();
        }
      }, 4000);
    };
  }
}

/* =========================================================================
   AUTH STORE (SERVER-SIDE SESSION + PBKDF2 + ANTI-BRUTEFORCE)
   ========================================================================= */
class AuthStore {
  constructor() {
    this.currentUser = null;
  }

  async fetchMe() {
    try {
      const res = await fetch('/api/auth/me', {
        credentials: 'same-origin',
        cache: 'no-store'
      });
      if (!res.ok) {
        this.currentUser = null;
        return null;
      }
      const data = await res.json();
      this.currentUser = data.user || null;
      return this.currentUser;
    } catch (e) {
      this.currentUser = null;
      return null;
    }
  }

  async login(username, password) {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        username: username.trim(),
        password: password.trim()
      })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Username atau password salah.');
    }
    this.currentUser = data.user;
    return this.currentUser;
  }

  async logout() {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin'
      });
    } finally {
      this.currentUser = null;
    }
  }

  getUser() {
    return this.currentUser;
  }

  isLoggedIn() {
    return !!this.currentUser;
  }

  isAdmin() {
    return this.currentUser && this.currentUser.role === 'admin';
  }

  isSekre() {
    return this.currentUser && this.currentUser.role === 'sekre';
  }
}

// Global instances
window.aspirasiStore = new AspirasiStore();
window.authStore = new AuthStore();
