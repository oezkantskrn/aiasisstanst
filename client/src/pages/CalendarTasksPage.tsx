import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest, formatTrDate, PLATFORM_NAMES } from '../api';
import type { NoteItem, PostItem, TaskItem } from '../types';
import { IconCheck, IconPlus, IconSend, IconTrash } from '../components/Icons';

interface Props {
  onSendNoteToComposer: (title: string, content: string) => void;
  onToast: (type: 'info' | 'success' | 'error', text: string) => void;
}

const DOW = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];

export function CalendarTasksPage({ onSendNoteToComposer, onToast }: Props) {
  const [tab, setTab] = useState<'calendar' | 'tasks' | 'notes'>('calendar');
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Month navigation
  const [viewDate, setViewDate] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  // Task form
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDue, setTaskDue] = useState('');
  const [taskPriority, setTaskPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [taskPlatform, setTaskPlatform] = useState('');

  // Note form
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteTags, setNoteTags] = useState('');
  const [noteQuery, setNoteQuery] = useState('');

  const load = useCallback(async () => {
    try {
      const [pRes, tRes, nRes] = await Promise.all([
        apiRequest<{ posts: PostItem[] }>('/api/posts'),
        apiRequest<{ tasks: TaskItem[] }>('/api/workspace/tasks'),
        apiRequest<{ notes: NoteItem[] }>('/api/workspace/notes'),
      ]);
      setPosts(pRes.posts);
      setTasks(tRes.tasks);
      setNotes(nRes.notes);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Takvim verileri alınamadı.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    load();
  }, [load]);

  const calendarCells = useMemo(() => {
    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const todayStr = new Date().toISOString().slice(0, 10);

    const cells: Array<{ dateKey: string; day: number; inMonth: boolean; isToday: boolean; items: PostItem[] }> = [];
    for (let i = 0; i < 42; i += 1) {
      const d = new Date(year, month, i - startOffset + 1);
      const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const items = posts.filter((p) => {
        const ref = p.scheduledAt || p.publishedAt || p.createdAt;
        return ref && ref.slice(0, 10) === dateKey;
      });
      cells.push({
        dateKey,
        day: d.getDate(),
        inMonth: d.getMonth() === month && i - startOffset >= 0 && i - startOffset < daysInMonth,
        isToday: dateKey === todayStr,
        items,
      });
    }
    return cells;
  }, [viewDate, posts]);

  const addTask = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ task: TaskItem }>('/api/workspace/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: taskTitle,
          dueAt: taskDue ? new Date(taskDue).toISOString() : null,
          priority: taskPriority,
          linkedPlatform: taskPlatform,
        }),
      });
      setTasks((prev) => [res.task, ...prev]);
      setTaskTitle('');
      setTaskDue('');
      onToast('success', 'Görev/hatırlatıcı eklendi.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Görev eklenemedi.');
    }
  };

  const toggleTask = async (task: TaskItem) => {
    const next = task.status === 'done' ? 'todo' : 'done';
    try {
      const res = await apiRequest<{ task: TaskItem }>(`/api/workspace/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      });
      setTasks((prev) => prev.map((t) => (t.id === task.id ? res.task : t)));
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Güncellenemedi.');
    }
  };

  const deleteTask = async (id: string) => {
    await apiRequest(`/api/workspace/tasks/${id}`, { method: 'DELETE' });
    setTasks((prev) => prev.filter((t) => t.id !== id));
  };

  const addNote = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const tags = noteTags.split(',').map((t) => t.trim()).filter(Boolean);
      const res = await apiRequest<{ note: NoteItem }>('/api/workspace/notes', {
        method: 'POST',
        body: JSON.stringify({ title: noteTitle, content: noteContent, tags }),
      });
      setNotes((prev) => [res.note, ...prev]);
      setNoteTitle('');
      setNoteContent('');
      setNoteTags('');
      onToast('success', 'Not kaydedildi.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Not kaydedilemedi.');
    }
  };

  const togglePin = async (note: NoteItem) => {
    const res = await apiRequest<{ note: NoteItem }>(`/api/workspace/notes/${note.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ pinned: !note.pinned }),
    });
    setNotes((prev) =>
      prev.map((n) => (n.id === note.id ? res.note : n)).sort((a, b) => Number(b.pinned) - Number(a.pinned)),
    );
  };

  const deleteNote = async (id: string) => {
    await apiRequest(`/api/workspace/notes/${id}`, { method: 'DELETE' });
    setNotes((prev) => prev.filter((n) => n.id !== id));
  };

  const filteredNotes = notes.filter(
    (n) =>
      !noteQuery.trim() ||
      n.title.toLowerCase().includes(noteQuery.toLowerCase()) ||
      n.content.toLowerCase().includes(noteQuery.toLowerCase()),
  );

  if (loading) {
    return <div className="empty-state"><span className="spinner" /><span>Takvim ve görevler yükleniyor…</span></div>;
  }

  return (
    <div className="page-container fade-in">
      <div className="page-header">
        <div>
          <h1>İçerik Takvimi, Görevler & Notlar</h1>
          <p className="page-subtitle">
            Planlanmış gönderileri aylık görünümde takip edin, çekim/paylaşım hatırlatıcıları ekleyin ve içerik fikirlerinizi not alın.
          </p>
        </div>
        <div className="tabs">
          <button type="button" className={`tab-btn ${tab === 'calendar' ? 'active' : ''}`} onClick={() => setTab('calendar')}>
            İçerik Takvimi
          </button>
          <button type="button" className={`tab-btn ${tab === 'tasks' ? 'active' : ''}`} onClick={() => setTab('tasks')}>
            Görevler ({tasks.filter((t) => t.status !== 'done').length})
          </button>
          <button type="button" className={`tab-btn ${tab === 'notes' ? 'active' : ''}`} onClick={() => setTab('notes')}>
            Notlar ({notes.length})
          </button>
        </div>
      </div>

      {tab === 'calendar' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card-header" style={{ marginBottom: 0 }}>
            <h2 style={{ textTransform: 'capitalize' }}>
              {viewDate.toLocaleString('tr-TR', { month: 'long', year: 'numeric' })}
            </h2>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="btn btn-sm" onClick={() => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1))}>
                Önceki Ay
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setViewDate(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>
                Bugün
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1))}>
                Sonraki Ay
              </button>
            </div>
          </div>

          <div className="calendar-grid">
            {DOW.map((d) => (
              <div key={d} className="calendar-dow">{d}</div>
            ))}
            {calendarCells.map((cell) => (
              <div
                key={cell.dateKey}
                className={`calendar-cell ${cell.inMonth ? '' : 'muted'} ${cell.isToday ? 'today' : ''}`}
              >
                <span className="calendar-day-num">{cell.day}</span>
                {cell.items.slice(0, 3).map((item) => (
                  <div key={item.id} className={`calendar-pill ${item.status}`} title={item.title || item.masterBody}>
                    {item.title || item.masterBody.slice(0, 22)}
                  </div>
                ))}
                {cell.items.length > 3 && (
                  <span className="text-xs text-muted">+{cell.items.length - 3} daha</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'tasks' && (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <form className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }} onSubmit={addTask}>
            <h3>Yeni Görev / Hatırlatıcı</h3>
            <div className="field">
              <label htmlFor="task-title">Görev Başlığı</label>
              <input id="task-title" className="input" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Örn. Reels kapağını dışa aktar" required />
            </div>
            <div className="form-grid-2">
              <div className="field">
                <label htmlFor="task-due">Tarih & Saat</label>
                <input id="task-due" type="datetime-local" className="input" value={taskDue} onChange={(e) => setTaskDue(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="task-priority">Öncelik</label>
                <select id="task-priority" className="select" value={taskPriority} onChange={(e) => setTaskPriority(e.target.value as 'low' | 'medium' | 'high')}>
                  <option value="high">Yüksek</option>
                  <option value="medium">Orta</option>
                  <option value="low">Düşük</option>
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="task-platform">İlgili Kanal (isteğe bağlı)</label>
              <select id="task-platform" className="select" value={taskPlatform} onChange={(e) => setTaskPlatform(e.target.value)}>
                <option value="">Genel</option>
                {Object.entries(PLATFORM_NAMES).map(([id, name]) => (
                  <option key={id} value={id}>{name}</option>
                ))}
              </select>
            </div>
            <button type="submit" className="btn btn-primary" style={{ alignSelf: 'flex-start' }}>
              <IconPlus size={14} /> Görev Ekle
            </button>
          </form>

          <div className="card">
            <div className="card-header"><h3>Görev Listesi</h3></div>
            <div className="list-stack">
              {tasks.length === 0 ? (
                <p className="text-sm text-muted">Henüz görev eklenmedi.</p>
              ) : (
                tasks.map((task) => {
                  const overdue = task.status !== 'done' && task.dueAt && new Date(task.dueAt).getTime() < Date.now();
                  return (
                    <div key={task.id} className="list-row">
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                        <button
                          type="button"
                          className={`btn btn-sm ${task.status === 'done' ? 'btn-primary' : ''}`}
                          style={{ width: 28, height: 28, padding: 0, borderRadius: '50%' }}
                          onClick={() => toggleTask(task)}
                          title={task.status === 'done' ? 'Yeniden aç' : 'Tamamlandı olarak işaretle'}
                        >
                          {task.status === 'done' && <IconCheck size={14} />}
                        </button>
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 13.5, textDecoration: task.status === 'done' ? 'line-through' : 'none', opacity: task.status === 'done' ? 0.6 : 1 }}>
                            {task.title}
                          </div>
                          <div className="text-xs text-muted">
                            {task.dueAt ? formatTrDate(task.dueAt) : 'Tarihsiz'}
                            {task.linkedPlatform ? ` · ${PLATFORM_NAMES[task.linkedPlatform] || task.linkedPlatform}` : ''}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        {overdue && <span className="badge badge-danger">Gecikmiş</span>}
                        <span className={`badge ${task.priority === 'high' ? 'badge-danger' : task.priority === 'medium' ? 'badge-warning' : 'badge-neutral'}`}>
                          {task.priority === 'high' ? 'Yüksek' : task.priority === 'medium' ? 'Orta' : 'Düşük'}
                        </span>
                        <button type="button" className="btn btn-sm btn-ghost" onClick={() => deleteTask(task.id)}>
                          <IconTrash size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'notes' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <form className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }} onSubmit={addNote}>
            <h3>Yeni İçerik Notu / Fikir</h3>
            <div className="form-grid-2">
              <div className="field">
                <label htmlFor="note-title">Not Başlığı</label>
                <input id="note-title" className="input" value={noteTitle} onChange={(e) => setNoteTitle(e.target.value)} placeholder="Örn. Hafta sonu Reels fikri" required />
              </div>
              <div className="field">
                <label htmlFor="note-tags">Etiketler (virgülle)</label>
                <input id="note-tags" className="input" value={noteTags} onChange={(e) => setNoteTags(e.target.value)} placeholder="Hook, Video, Kampanya" />
              </div>
            </div>
            <div className="field">
              <label htmlFor="note-content">Not İçeriği</label>
              <textarea id="note-content" className="textarea" rows={3} value={noteContent} onChange={(e) => setNoteContent(e.target.value)} placeholder="Taslağa dönüştürmek istediğiniz fikir veya sponsor brief notu…" required />
            </div>
            <button type="submit" className="btn btn-primary" style={{ alignSelf: 'flex-start' }}>
              <IconPlus size={14} /> Notu Kaydet
            </button>
          </form>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3>Kayıtlı Notlar ({filteredNotes.length})</h3>
            <input
              className="input"
              style={{ maxWidth: 260 }}
              value={noteQuery}
              onChange={(e) => setNoteQuery(e.target.value)}
              placeholder="Notlarda ara…"
            />
          </div>

          <div className="grid-auto">
            {filteredNotes.map((note) => (
              <div key={note.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <strong>{note.title}</strong>
                  {note.pinned && <span className="badge badge-accent">Sabit</span>}
                </div>
                <p className="text-sm text-secondary" style={{ whiteSpace: 'pre-wrap' }}>{note.content}</p>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {note.tags.map((t) => (
                    <span key={t} className="badge badge-neutral">#{t}</span>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 6, marginTop: 'auto', paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}>
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => onSendNoteToComposer(note.title, note.content)}>
                    <IconSend size={12} /> Taslağa Gönder
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => togglePin(note)}>
                    {note.pinned ? 'Kaldır' : 'Sabitle'}
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost" style={{ marginLeft: 'auto' }} onClick={() => deleteNote(note.id)}>
                    <IconTrash size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
