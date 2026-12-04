import { useState, useEffect } from 'react';
import './App.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

const PRIORITY_COLORS = {
  High: '#ef4444',
  Medium: '#f59e0b',
  Low: '#10b981',
};

const PRIORITY_RANK = {
  High: 3,
  Medium: 2,
  Low: 1,
};

function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'dark');

  useEffect(() => {
    if (theme === 'light') {
      document.body.classList.add('light-mode');
    } else {
      document.body.classList.remove('light-mode');
    }
    localStorage.setItem('theme', theme);
  }, [theme]);

  const [authMode, setAuthMode] = useState('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [currentUser, setCurrentUser] = useState(() => localStorage.getItem('currentUser') || null);
  const [token, setToken] = useState(() => localStorage.getItem('authToken') || null);

  const [task, setTask] = useState('');
  const [priority, setPriority] = useState('Medium');
  const [dueDate, setDueDate] = useState('');
  const [tasksList, setTasksList] = useState([]);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [taskError, setTaskError] = useState('');

  const [editingId, setEditingId] = useState(null);
  const [editingText, setEditingText] = useState('');
  const [editingPriority, setEditingPriority] = useState('Medium');
  const [editingDueDate, setEditingDueDate] = useState('');

  const [filter, setFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('default');

  useEffect(() => {
    if (currentUser && token) {
      localStorage.setItem('currentUser', currentUser);
      localStorage.setItem('authToken', token);
    } else {
      localStorage.removeItem('currentUser');
      localStorage.removeItem('authToken');
    }
  }, [currentUser, token]);

  const authHeaders = token
    ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
    : { 'Content-Type': 'application/json' };

  useEffect(() => {
    if (!currentUser || !token) {
      setTasksList([]);
      return;
    }

    const fetchTasks = async () => {
      setTasksLoading(true);
      setTaskError('');
      try {
        const res = await fetch(`${API_URL}/api/tasks`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok) {
          setTaskError(data.error || 'Failed to load tasks.');
        } else {
          setTasksList(data);
        }
      } catch {
        setTaskError('Cannot connect to backend server (http://localhost:4000).');
        
      } finally {
        setTasksLoading(false);
      }
    };

    fetchTasks();
  }, [currentUser, token]);

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    const endpoint = authMode === 'login' ? '/api/login' : '/api/register';
    try {
      const res = await fetch(`${API_URL}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Authentication failed.');
        return;
      }
      setCurrentUser(data.username);
      setToken(data.token);
      setUsername('');
      setPassword('');
    } catch {
      setAuthError('Cannot connect to backend server (http://localhost:4000).');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setToken(null);
    setAuthMode('login');
    setEditingId(null);
    setEditingText('');
    setSearchQuery('');
    setSortBy('default');
  };

  const addTask = async (e) => {
    e.preventDefault();
    if (task.trim() === '' || !currentUser || !token) return;
    setTaskError('');
    try {
      const res = await fetch(`${API_URL}/api/tasks`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ text: task.trim(), priority, dueDate }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTaskError(data.error || 'Failed to add task.');
        return;
      }
      setTasksList([...tasksList, data]);
      setTask('');
      setPriority('Medium');
      setDueDate('');
    } catch {
      setTaskError('Cannot connect to backend server.');
    }
  };

  const toggleTask = async (item) => {
    if (!token) return;
    setTaskError('');
    try {
      const res = await fetch(`${API_URL}/api/tasks/${item.id}`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({ completed: !item.completed }),
      });
      const updated = await res.json();
      if (!res.ok) {
        setTaskError(updated.error || 'Failed to update task.');
        return;
      }
      setTasksList(tasksList.map((t) => (t.id === item.id ? updated : t)));
    } catch {
      setTaskError('Cannot connect to backend server.');
    }
  };

  const startEditing = (item) => {
    setEditingId(item.id);
    setEditingText(item.text);
    setEditingPriority(item.priority || 'Medium');
    setEditingDueDate(item.dueDate || '');
  };

  const saveEdit = async (id) => {
    if (editingText.trim() === '' || !token) return;
    setTaskError('');
    try {
      const res = await fetch(`${API_URL}/api/tasks/${id}`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({
          text: editingText.trim(),
          priority: editingPriority,
          dueDate: editingDueDate,
        }),
      });
      const updated = await res.json();
      if (!res.ok) {
        setTaskError(updated.error || 'Failed to save edit.');
        return;
      }
      setTasksList(tasksList.map((t) => (t.id === id ? updated : t)));
      setEditingId(null);
      setEditingText('');
    } catch {
      setTaskError('Cannot connect to backend server.');
    }
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditingText('');
  };

  const deleteTask = async (id) => {
    if (!token) return;
    setTaskError('');
    try {
      const res = await fetch(`${API_URL}/api/tasks/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const errData = await res.json();
        setTaskError(errData.error || 'Failed to delete task.');
        return;
      }
      setTasksList(tasksList.filter((t) => t.id !== id));
    } catch {
      setTaskError('Cannot connect to backend server.');
    }
  };

  const clearCompleted = async () => {
    if (!currentUser || !token) return;
    setTaskError('');
    try {
      const res = await fetch(`${API_URL}/api/tasks/completed`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setTaskError('Failed to clear completed tasks.');
        return;
      }
      setTasksList(tasksList.filter((t) => !t.completed));
    } catch {
      setTaskError('Cannot connect to backend server.');
    }
  };

  const isOverdue = (item) => {
    if (!item.dueDate || item.completed) return false;
    const today = new Date().toISOString().split('T')[0];
    return item.dueDate < today;
  };

  const visibleTasks = tasksList
    .filter((item) => {
      if (filter === 'active' && item.completed) return false;
      if (filter === 'completed' && !item.completed) return false;
      if (priorityFilter !== 'All' && item.priority !== priorityFilter) return false;
      if (searchQuery.trim() !== '') {
        const q = searchQuery.trim().toLowerCase();
        const matchesText = (item.text || '').toLowerCase().includes(q);
        const matchesPriority = (item.priority || '').toLowerCase().includes(q);
        const matchesDate = (item.dueDate || '').toLowerCase().includes(q);
        if (!matchesText && !matchesPriority && !matchesDate) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'priorityDesc') return (PRIORITY_RANK[b.priority] || 0) - (PRIORITY_RANK[a.priority] || 0);
      if (sortBy === 'priorityAsc') return (PRIORITY_RANK[a.priority] || 0) - (PRIORITY_RANK[b.priority] || 0);
      if (sortBy === 'dueDateAsc') {
        if (!a.dueDate && !b.dueDate) return 0;
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        return a.dueDate.localeCompare(b.dueDate);
      }
      if (sortBy === 'dueDateDesc') {
        if (!a.dueDate && !b.dueDate) return 0;
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        return b.dueDate.localeCompare(a.dueDate);
      }
      return 0;
    });

  const remainingCount = tasksList.filter((item) => !item.completed).length;
  const completedCount = tasksList.filter((item) => item.completed).length;

  const themeToggleButton = (
    <button
      type="button"
      onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
      className="btn btn-secondary"
    >
      {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
    </button>
  );

  if (!currentUser || !token) {
    return (
      <div className="app-shell">
        <div className="auth-container">
          <div className="top-bar">
            <span className="user-badge">Task Manager</span>
            <div className="top-actions">{themeToggleButton}</div>
          </div>

          <h1 className="app-title">{authMode === 'login' ? 'Login' : 'Register'}</h1>

          <div className="filter-pills" style={{ justifyContent: 'center', marginBottom: '18px' }}>
            <button
              type="button"
              onClick={() => { setAuthMode('login'); setAuthError(''); }}
              className={`btn btn-secondary ${authMode === 'login' ? 'active' : ''}`}
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => { setAuthMode('register'); setAuthError(''); }}
              className={`btn btn-secondary ${authMode === 'register' ? 'active' : ''}`}
            >
              Register
            </button>
          </div>

          <form
            onSubmit={handleAuthSubmit}
            style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
          >
            <input
              type="text"
              placeholder="Username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="input-field"
              required
            />
            <input
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input-field"
              required
            />

            {authError && <p className="error-text">{authError}</p>}

            <button type="submit" disabled={authLoading} className="btn btn-success">
              {authLoading ? 'Please wait...' : authMode === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <div className="app-container">
        <div className="top-bar">
          <span className="user-badge">
            Welcome, <strong>{currentUser}</strong>
          </span>
          <div className="top-actions">
            {themeToggleButton}
            <button type="button" onClick={handleLogout} className="btn btn-secondary">
              Logout
            </button>
          </div>
        </div>

        <h1 className="app-title">My Tasks</h1>

        {taskError && <p className="error-text">{taskError}</p>}

        <form onSubmit={addTask} className="task-form">
          <input
            type="text"
            placeholder="Enter a new task..."
            value={task}
            onChange={(e) => setTask(e.target.value)}
            className="input-field"
          />
          <select value={priority} onChange={(e) => setPriority(e.target.value)} className="select-field">
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
          <input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="input-field"
          />
          <button type="submit" className="btn btn-primary">Add</button>
        </form>

        <div className="toolbar-row">
          <input
            type="text"
            placeholder="Search tasks..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="input-field search-input"
          />
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="select-field">
            <option value="default">Sort: Default</option>
            <option value="priorityDesc">Priority: High → Low</option>
            <option value="priorityAsc">Priority: Low → High</option>
            <option value="dueDateAsc">Due Date: Earliest First</option>
            <option value="dueDateDesc">Due Date: Latest First</option>
          </select>
        </div>

        <div className="filters-row">
          <div className="filter-pills">
            <button type="button" onClick={() => setFilter('all')} className={`btn btn-secondary ${filter === 'all' ? 'active' : ''}`}>
              All ({tasksList.length})
            </button>
            <button type="button" onClick={() => setFilter('active')} className={`btn btn-secondary ${filter === 'active' ? 'active' : ''}`}>
              Active ({remainingCount})
            </button>
            <button type="button" onClick={() => setFilter('completed')} className={`btn btn-secondary ${filter === 'completed' ? 'active' : ''}`}>
              Completed ({completedCount})
            </button>
          </div>
          <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className="select-field">
            <option value="All">Priority: All</option>
            <option value="High">Priority: High</option>
            <option value="Medium">Priority: Medium</option>
            <option value="Low">Priority: Low</option>
          </select>
        </div>

        <div className="meta-row">
          <span>
            {remainingCount} {remainingCount === 1 ? 'task' : 'tasks'} left (Showing {visibleTasks.length})
          </span>
          {completedCount > 0 && (
            <button type="button" onClick={clearCompleted} className="clear-btn">
              Clear Completed
            </button>
          )}
        </div>

        {tasksLoading ? (
          <p className="empty-state">Loading tasks...</p>
        ) : visibleTasks.length === 0 ? (
          <p className="empty-state">No matching tasks found.</p>
        ) : (
          <ul className="task-list">
            {visibleTasks.map((item) => {
              const overdue = isOverdue(item);
              return (
                <li key={item.id} className="task-card">
                  {editingId === item.id ? (
                    <div className="edit-row">
                      <input
                        type="text"
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        className="input-field"
                        style={{ flex: '1 1 150px' }}
                      />
                      <select value={editingPriority} onChange={(e) => setEditingPriority(e.target.value)} className="select-field">
                        <option value="High">High</option>
                        <option value="Medium">Medium</option>
                        <option value="Low">Low</option>
                      </select>
                      <input
                        type="date"
                        value={editingDueDate}
                        onChange={(e) => setEditingDueDate(e.target.value)}
                        className="input-field"
                      />
                      <button type="button" onClick={() => saveEdit(item.id)} className="btn btn-success">Save</button>
                      <button type="button" onClick={cancelEdit} className="btn btn-secondary">Cancel</button>
                    </div>
                  ) : (
                    <>
                      <div onClick={() => toggleTask(item)} className="task-main">
                        <div className="task-title-row">
                          <span className={`task-text ${item.completed ? 'completed' : ''}`}>{item.text}</span>
                          <span
                            className="priority-badge"
                            style={{ backgroundColor: PRIORITY_COLORS[item.priority] || '#f59e0b' }}
                          >
                            {item.priority}
                          </span>
                        </div>
                        {item.dueDate && (
                          <div className={`task-due ${overdue ? 'overdue' : ''}`}>
                            Due: {item.dueDate} {overdue ? '(Overdue)' : ''}
                          </div>
                        )}
                      </div>
                      <div className="task-actions">
                        <button type="button" onClick={() => startEditing(item)} className="btn btn-primary">Edit</button>
                        <button type="button" onClick={() => deleteTask(item.id)} className="btn btn-danger">Delete</button>
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

export default App;