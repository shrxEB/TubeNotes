// background.js

// This file acts as the "backend" of our Chrome Extension.
// It runs in the background and acts as a central hub, listening for messages
// from our popup (frontend) or content scripts (scripts injected into YouTube).

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  // Handle saving a new note
  if (request.type === "SAVE_NOTE") {
    saveNote(request.payload).then(() => {
      sendResponse({ status: "success" });
    });
    return true; // We return true to tell Chrome we will send the response asynchronously
  }
  
  // Handle fetching all notes for a specific video
  if (request.type === "GET_NOTES") {
    getNotes(request.payload.videoId).then((notes) => {
      sendResponse({ notes: notes });
    });
    return true;
  }
});

// Function to save a note into Chrome's Local Storage
async function saveNote(noteData) {
  const { videoId, videoTitle, timestamp, text } = noteData;
  
  // 1. Get existing notes for this video, or default to an empty array
  const data = await chrome.storage.local.get([videoId]);
  const existingNotes = data[videoId] || [];
  
  // 2. Add the new note to the array
  existingNotes.push({ 
    timestamp, 
    text,
    videoTitle,
    createdAt: Date.now() 
  });
  
  // 3. Save the updated array back to storage using the videoId as the key
  await chrome.storage.local.set({ [videoId]: existingNotes });
}

// Function to retrieve all notes for a specific video
async function getNotes(videoId) {
  const data = await chrome.storage.local.get([videoId]);
  return data[videoId] || [];
}

// Listen for clicks on the extension icon in the toolbar
chrome.action.onClicked.addListener((tab) => {
  // If the user is on a YouTube video or Short, toggle the sidebar UI
  if (tab.url && (tab.url.includes("youtube.com/watch") || tab.url.includes("youtube.com/shorts"))) {
    chrome.tabs.sendMessage(tab.id, { type: "TOGGLE_UI" });
  } else {
    // If anywhere else, open the new centralized dashboard
    chrome.tabs.create({ url: 'dashboard.html' });
  }
});
