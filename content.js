// content.js

// Keep track of the current video ID so we know when it changes
let currentVideoId = "";

// Initialize the UI when the script loads
function init() {
  // YouTube is a Single Page App, so the URL changes without a full reload.
  // We need to check if we are on a watch page or shorts page.
  const path = window.location.pathname;
  let videoId = null;

  if (path === '/watch') {
    const urlParams = new URLSearchParams(window.location.search);
    videoId = urlParams.get("v");
  } else if (path.startsWith('/shorts/')) {
    videoId = path.split('/')[2];
  }
  
  if (videoId && videoId !== currentVideoId) {
    currentVideoId = videoId;
    injectUI();
    loadNotes();
  }
}

// Inject our sleek, minimal UI into the YouTube page
function injectUI() {
  // Remove any existing containers to prevent YouTube SPA duplication bugs
  const existingContainers = document.querySelectorAll("#yt-notes-container");
  existingContainers.forEach(container => container.remove());

  const isShorts = window.location.pathname.startsWith('/shorts/');
  let targetNode = null;

  if (isShorts) {
    targetNode = document.body;
  } else {
    // We want to inject into YouTube's right column (#secondary-inner)
    targetNode = document.querySelector("#secondary-inner");
    if (!targetNode) {
      // YouTube's DOM might still be loading, retry in 500ms
      setTimeout(injectUI, 500);
      return;
    }
  }

  const container = document.createElement("div");
  container.id = "yt-notes-container";
  if (isShorts) {
    container.classList.add("yt-notes-shorts-mode");
  }

  const header = document.createElement("div");
  header.id = "yt-notes-header";
  
  const headerSpan = document.createElement("span");
  headerSpan.textContent = "Video Notes";
  
  const toggleBtn = document.createElement("button");
  toggleBtn.id = "yt-notes-toggle-btn";
  toggleBtn.textContent = "−";
  
  header.appendChild(headerSpan);
  header.appendChild(toggleBtn);

  const body = document.createElement("div");
  body.id = "yt-notes-body";
  body.style.display = "flex";
  body.style.flexDirection = "column";
  body.style.flex = "1";
  body.style.overflow = "hidden";

  const list = document.createElement("div");
  list.id = "yt-notes-list";

  const inputArea = document.createElement("div");
  inputArea.id = "yt-notes-input-area";

  const textarea = document.createElement("textarea");
  textarea.id = "yt-notes-textarea";
  textarea.placeholder = "Take a note at this timestamp...";

  const saveBtn = document.createElement("button");
  saveBtn.id = "yt-notes-save-btn";
  saveBtn.textContent = "Save Note";

  inputArea.appendChild(textarea);
  inputArea.appendChild(saveBtn);

  body.appendChild(list);
  body.appendChild(inputArea);

  container.appendChild(header);
  container.appendChild(body);
  
  // Hide by default until extension is clicked
  container.style.display = "none";

  if (isShorts) {
    targetNode.appendChild(container);
  } else {
    // Insert at the very top of the right column
    targetNode.insertBefore(container, targetNode.firstChild);
  }

  // Setup Event Listeners
  document.getElementById("yt-notes-toggle-btn").addEventListener("click", toggleUI);
  document.getElementById("yt-notes-save-btn").addEventListener("click", saveNote);
  
  // Allow pressing Enter (without shift) to save
  document.getElementById("yt-notes-textarea").addEventListener("keypress", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      saveNote();
    }
  });
}

// Toggle collapse/expand
function toggleUI() {
  const body = document.getElementById("yt-notes-body");
  const btn = document.getElementById("yt-notes-toggle-btn");
  if (body.style.display === "none") {
    body.style.display = "flex";
    btn.innerText = "−";
  } else {
    body.style.display = "none";
    btn.innerText = "+";
  }
}

// Format seconds into MM:SS or HH:MM:SS
function formatTime(seconds) {
  const date = new Date(null);
  date.setSeconds(seconds);
  const timeString = date.toISOString().substr(11, 8);
  return timeString.startsWith("00:") ? timeString.substr(3) : timeString;
}

// Extract the most accurate video title, including active chapters
function getBestVideoTitle() {
  let title = "";
  
  const isShorts = window.location.pathname.startsWith('/shorts/');
  if (isShorts) {
    const activeShortTitle = document.querySelector('ytd-reel-video-renderer[is-active] h2.title yt-formatted-string');
    if (activeShortTitle && activeShortTitle.innerText) {
      return activeShortTitle.innerText.trim();
    }
  }

  // 1. Try to get the exact title from the DOM (avoids notification counts like "(2) Video")
  const h1El = document.querySelector('h1.ytd-watch-metadata yt-formatted-string, h1.title yt-formatted-string');
  if (h1El && h1El.innerText) {
    title = h1El.innerText;
  } else {
    // Fallback
    title = document.title.replace(/^\(\d+\)\s+/, '').replace(' - YouTube', '').trim();
  }

  // 2. Try to grab the current Chapter / Subpart title if it exists
  const chapterEl = document.querySelector('.ytp-chapter-title-content');
  if (chapterEl && chapterEl.innerText && chapterEl.innerText.trim() !== "") {
    title = `${title} • [${chapterEl.innerText.trim()}]`;
  }

  return title;
}

// Save a note using the background script
function saveNote() {
  const textarea = document.getElementById("yt-notes-textarea");
  const text = textarea.value.trim();
  if (!text) return;

  const isShorts = window.location.pathname.startsWith('/shorts/');
  let videoElement = null;
  if (isShorts) {
    videoElement = document.querySelector("ytd-reel-video-renderer[is-active] video");
    if (!videoElement) videoElement = document.querySelector("video"); // Fallback
  } else {
    videoElement = document.querySelector("video");
  }

  const timestamp = videoElement ? Math.floor(videoElement.currentTime) : 0;

  const videoTitle = getBestVideoTitle();

  // Send message to background.js to save the note
  chrome.runtime.sendMessage({
    type: "SAVE_NOTE",
    payload: {
      videoId: currentVideoId,
      videoTitle: videoTitle,
      timestamp: timestamp,
      text: text
    }
  }, (response) => {
    if (response && response.status === "success") {
      textarea.value = ""; // Clear input
      loadNotes(); // Reload list
    }
  });
}

// Load notes from the background script
function loadNotes() {
  chrome.runtime.sendMessage({
    type: "GET_NOTES",
    payload: { videoId: currentVideoId }
  }, (response) => {
    if (response && response.notes) {
      renderNotes(response.notes);
    }
  });
}

// Render the notes in the UI
function renderNotes(notes) {
  const list = document.getElementById("yt-notes-list");
  if (!list) return;
  
  list.textContent = ""; // Clear current notes
  
  // Sort notes by timestamp
  notes.sort((a, b) => a.timestamp - b.timestamp);

  if (notes.length === 0) {
    const emptyMsg = document.createElement("div");
    emptyMsg.style.color = "#aaa";
    emptyMsg.style.textAlign = "center";
    emptyMsg.style.marginTop = "20px";
    emptyMsg.textContent = "No notes yet. Add one below!";
    list.appendChild(emptyMsg);
    return;
  }

  notes.forEach(note => {
    const noteEl = document.createElement("div");
    noteEl.className = "yt-note-item";
    
    // Create clickable timestamp that seeks the video
    const timeSpan = document.createElement("span");
    timeSpan.className = "yt-note-timestamp";
    timeSpan.innerText = formatTime(note.timestamp);
    timeSpan.onclick = () => {
      const isShorts = window.location.pathname.startsWith('/shorts/');
      let videoElement = null;
      if (isShorts) {
        videoElement = document.querySelector("ytd-reel-video-renderer[is-active] video");
        if (!videoElement) videoElement = document.querySelector("video");
      } else {
        videoElement = document.querySelector("video");
      }

      if (videoElement) {
        videoElement.currentTime = note.timestamp;
        videoElement.play();
      }
    };

    const textDiv = document.createElement("div");
    textDiv.innerText = note.text;

    noteEl.appendChild(timeSpan);
    noteEl.appendChild(textDiv);
    list.appendChild(noteEl);
  });
  
  // Scroll to bottom
  list.scrollTop = list.scrollHeight;
}

// Because YouTube acts like a Single Page App, we need to detect navigation
// using a MutationObserver or by listening to YouTube's custom events.
document.addEventListener("yt-navigate-finish", init);

// Listen for messages from the background script (like when the extension icon is clicked)
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === "TOGGLE_UI") {
    const container = document.getElementById("yt-notes-container");
    if (!container) {
      currentVideoId = ""; // Force re-evaluation
      init();
      // init() injects it as hidden, so we immediately show it since the user clicked
      const newContainer = document.getElementById("yt-notes-container");
      if (newContainer) newContainer.style.display = "flex";
    } else {
      container.style.display = container.style.display === "none" ? "flex" : "none";
    }
  }
});

// Initial run
init();
