let allGlobalNotes = [];
let currentEditingNote = null;

document.addEventListener('DOMContentLoaded', () => {
  loadAllNotes();

  // Setup search listener
  const searchInput = document.getElementById('search-input');
  searchInput.addEventListener('input', (e) => {
    handleSearch(e.target.value);
  });

  // Setup modal listeners
  document.getElementById('edit-modal-cancel').addEventListener('click', closeEditModal);
  document.getElementById('edit-modal-save').addEventListener('click', saveEditedNote);
  document.getElementById('edit-modal-overlay').addEventListener('click', (e) => {
    if (e.target.id === 'edit-modal-overlay') closeEditModal();
  });
});

function loadAllNotes() {
  chrome.storage.local.get(null, (data) => {
    document.getElementById('loading-state').style.display = 'none';

    // Flatten all notes
    const allNotes = [];
    for (const videoId in data) {
      const notesArray = data[videoId];
      if (Array.isArray(notesArray)) {
        notesArray.forEach(note => {
          allNotes.push({
            ...note,
            videoId: videoId
          });
        });
      }
    }

    if (allNotes.length === 0) {
      document.getElementById('empty-state').style.display = 'block';
      document.getElementById('notes-container').innerHTML = '';
      document.getElementById('no-results-state').style.display = 'none';
      allGlobalNotes = [];
      return;
    } else {
      document.getElementById('empty-state').style.display = 'none';
    }

    // Sort by newest first
    allNotes.sort((a, b) => b.createdAt - a.createdAt);
    
    // Save to global state for searching
    allGlobalNotes = allNotes;

    // Check if there is an active search
    const searchInput = document.getElementById('search-input');
    if (searchInput && searchInput.value) {
      handleSearch(searchInput.value);
    } else {
      renderNotes(allNotes);
    }
  });
}

function handleSearch(query) {
  if (!query) {
    renderNotes(allGlobalNotes);
    return;
  }

  const lowerQuery = query.toLowerCase();
  const filteredNotes = allGlobalNotes.filter(note => {
    const textMatch = note.text && note.text.toLowerCase().includes(lowerQuery);
    const titleMatch = note.videoTitle && note.videoTitle.toLowerCase().includes(lowerQuery);
    return textMatch || titleMatch;
  });

  renderNotes(filteredNotes, true);
}

function deleteNote(videoId, createdAt) {
  if (!confirm('Are you sure you want to delete this note?')) {
    return;
  }

  chrome.storage.local.get([videoId], (data) => {
    const notes = data[videoId] || [];
    const updatedNotes = notes.filter(n => n.createdAt !== createdAt);
    
    if (updatedNotes.length === 0) {
      chrome.storage.local.remove([videoId], () => {
        loadAllNotes();
      });
    } else {
      chrome.storage.local.set({ [videoId]: updatedNotes }, () => {
        loadAllNotes();
      });
    }
  });
}

function renderNotes(notesArray, isSearch = false) {
  const container = document.getElementById('notes-container');
  const noResultsState = document.getElementById('no-results-state');
  
  container.innerHTML = '';

  if (notesArray.length === 0) {
    if (isSearch) {
      noResultsState.style.display = 'block';
    }
    return;
  } else {
    noResultsState.style.display = 'none';
  }

  // Group notes by date
  const groupedNotes = {};
  notesArray.forEach(note => {
    const date = new Date(note.createdAt);
    const dateString = date.toLocaleDateString('en-US', { 
      month: 'long', 
      day: 'numeric', 
      year: 'numeric' 
    });

    if (!groupedNotes[dateString]) {
      groupedNotes[dateString] = [];
    }
    groupedNotes[dateString].push(note);
  });

  // Render groups
  for (const date in groupedNotes) {
    const notesForDate = groupedNotes[date];

    const groupDiv = document.createElement('div');
    groupDiv.className = 'date-group';

    // If searching, we still show the date header
    const header = document.createElement('h2');
    header.className = 'date-header';
    header.textContent = date;
    groupDiv.appendChild(header);

    const gridDiv = document.createElement('div');
    gridDiv.className = 'notes-grid';

    notesForDate.forEach(note => {
      const card = document.createElement('div');
      card.className = 'note-card';

      const displayTitle = note.videoTitle || `YouTube Video (${note.videoId})`;
      const link = `https://www.youtube.com/watch?v=${note.videoId}&t=${note.timestamp}s`;

      card.innerHTML = `
        <div class="note-header">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 8px;">
            <a href="${link}" target="_blank" class="video-title" title="${escapeHtml(displayTitle)}">${escapeHtml(displayTitle)}</a>
            <button class="delete-note-btn" title="Delete Note">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path></svg>
            </button>
          </div>
          <a href="${link}" target="_blank" class="timestamp-badge">${formatTime(note.timestamp)}</a>
        </div>
        <div class="note-text">${escapeHtml(note.text)}</div>
      `;

      // Add delete event listener
      const deleteBtn = card.querySelector('.delete-note-btn');
      deleteBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        deleteNote(note.videoId, note.createdAt);
      });

      // Add click to edit
      card.addEventListener('click', (e) => {
        // Ignore clicks on links or the delete button
        if (e.target.closest('a') || e.target.closest('button')) return;
        openEditModal(note);
      });

      gridDiv.appendChild(card);
    });

    groupDiv.appendChild(gridDiv);
    container.appendChild(groupDiv);
  }
}

function openEditModal(note) {
  currentEditingNote = note;
  const displayTitle = note.videoTitle || `YouTube Video (${note.videoId})`;
  document.getElementById('edit-modal-title').textContent = displayTitle;
  document.getElementById('edit-modal-timestamp').textContent = formatTime(note.timestamp);
  document.getElementById('edit-modal-textarea').value = note.text;
  document.getElementById('edit-modal-overlay').style.display = 'flex';
  document.getElementById('edit-modal-textarea').focus();
}

function closeEditModal() {
  currentEditingNote = null;
  document.getElementById('edit-modal-overlay').style.display = 'none';
}

function saveEditedNote() {
  if (!currentEditingNote) return;
  const newText = document.getElementById('edit-modal-textarea').value;
  
  chrome.storage.local.get([currentEditingNote.videoId], (data) => {
    const notes = data[currentEditingNote.videoId] || [];
    const noteIndex = notes.findIndex(n => n.createdAt === currentEditingNote.createdAt);
    
    if (noteIndex !== -1) {
      notes[noteIndex].text = newText;
      chrome.storage.local.set({ [currentEditingNote.videoId]: notes }, () => {
        closeEditModal();
        loadAllNotes();
      });
    }
  });
}

// Helper to format seconds into MM:SS
function formatTime(seconds) {
  const date = new Date(null);
  date.setSeconds(seconds);
  const timeString = date.toISOString().substr(11, 8);
  return timeString.startsWith("00:") ? timeString.substr(3) : timeString;
}

// Helper to prevent XSS
function escapeHtml(unsafe) {
    if (!unsafe) return "";
    return unsafe.toString()
         .replace(/&/g, "&amp;")
         .replace(/</g, "&lt;")
         .replace(/>/g, "&gt;")
         .replace(/"/g, "&quot;")
         .replace(/'/g, "&#039;");
}
