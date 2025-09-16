let lastOnline = [];

document.addEventListener("DOMContentLoaded", () => {
  const apiKeyInput = document.getElementById("apiKey");
  const apiSecretInput = document.getElementById("apiSecret");
  const saveBtn = document.getElementById("saveBtn");
  const refreshBtn = document.getElementById("refreshBtn");
  const friendsList = document.getElementById("friendsList");

  const myHandleInput = document.getElementById("myHandle");
  const saveHandleBtn = document.getElementById("saveHandleBtn");

  // Load saved keys + handle
  chrome.storage.local.get(["apiKey", "apiSecret", "myHandle"], (data) => {
    if (data.apiKey) apiKeyInput.value = data.apiKey;
    if (data.apiSecret) apiSecretInput.value = data.apiSecret;
    if (data.myHandle) myHandleInput.value = data.myHandle;
  });

  // Save API keys
  saveBtn.addEventListener("click", () => {
    chrome.storage.local.set({
      apiKey: apiKeyInput.value,
      apiSecret: apiSecretInput.value
    }, () => {
      alert("API credentials saved!");
    });
  });

  // Save handle
  saveHandleBtn.addEventListener("click", () => {
    chrome.storage.local.set({
      myHandle: myHandleInput.value
    }, () => {
      alert("Handle saved!");
    });
  });

  // Refresh button
  refreshBtn.addEventListener("click", async () => {
    console.log("Refresh clicked ✅");
    await refreshFriends(apiKeyInput.value, apiSecretInput.value, friendsList);

    // Check my rating changes
    chrome.storage.local.get("myHandle", (data) => {
      if (data.myHandle) {
        checkRatingChanges(data.myHandle);
      }
    });
  });
});

// -------------------- Friends Functions --------------------

async function refreshFriends(apiKey, apiSecret, friendsList) {
  if (!apiKey || !apiSecret) {
    alert("Please enter API Key and Secret.");
    return;
  }

  try {
    const data = await getOnlineFriends(apiKey, apiSecret);
    friendsList.innerHTML = "";

    if (data.status === "OK") {
      const onlineFriends = data.result;

      if (onlineFriends.length === 0) {
        friendsList.innerHTML = "<li>No friends online 😢</li>";
      } else {
        // Get detailed info (rating, rank color)
        const infoData = await getUsersInfo(onlineFriends);
        infoData.result.forEach(user => {
          const li = document.createElement("li");
          const color = getRankColor(user.rank);
          li.innerHTML = `<a href="https://codeforces.com/profile/${user.handle}" 
                           target="_blank" 
                           style="color:${color}">${user.handle}</a> (${user.rating || "?"})`;
          friendsList.appendChild(li);
        });
      }

      // Notifications: new friends online
      const newOnline = data.result.filter(f => !lastOnline.includes(f));
      newOnline.forEach(friend => {
        chrome.notifications.create({
          type: "basic",
          iconUrl: "icon.png",
          title: "Friend Online",
          message: `${friend} just came online!`
        });
      });

      lastOnline = data.result;
    } else {
      alert("Error: " + data.comment);
    }
  } catch (err) {
    console.error("Fetch failed ❌", err);
    alert("Failed to fetch: " + err);
  }
}

// -------------------- API Helpers --------------------

async function getOnlineFriends(apiKey, secret) {
  const time = Math.floor(Date.now() / 1000);
  const rand = Math.random().toString(36).substring(2, 8);
  const params = `apiKey=${apiKey}&onlyOnline=true&time=${time}`;
  const toSign = `${rand}/user.friends?${params}#${secret}`;

  const hashHex = await sha512(toSign);
  const apiSig = `${rand}${hashHex}`;
  const url = `https://codeforces.com/api/user.friends?${params}&apiSig=${apiSig}`;

  console.log("Fetching:", url);

  const res = await fetch(url);
  return res.json();
}

async function getUsersInfo(handles) {
  const url = `https://codeforces.com/api/user.info?handles=${handles.join(";")}`;
  const res = await fetch(url);
  return res.json();
}

async function sha512(str) {
  const encoder = new TextEncoder();
  const data = encoder.encode(str);
  const hashBuffer = await crypto.subtle.digest("SHA-512", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, "0")).join("");
}

function getRankColor(rank) {
  if (!rank) return "black";
  rank = rank.toLowerCase();
  if (rank.includes("newbie")) return "gray";
  if (rank.includes("pupil")) return "green";
  if (rank.includes("specialist")) return "#03a89e";
  if (rank.includes("expert")) return "blue";
  if (rank.includes("candidate master")) return "#a0a";
  if (rank.includes("master")) return "orange";
  if (rank.includes("international master")) return "orange";
  if (rank.includes("grandmaster")) return "red";
  if (rank.includes("legendary grandmaster")) return "red";
  return "black";
}

// -------------------- Rating Tracker --------------------

async function checkRatingChanges(handle) {
  try {
    const url = `https://codeforces.com/api/user.rating?handle=${handle}`;
    const res = await fetch(url);
    const data = await res.json();

    if (data.status !== "OK" || data.result.length === 0) return;

    const latest = data.result[data.result.length - 1];
    const newRating = latest.newRating;
    const oldRating = latest.oldRating;

    chrome.storage.local.get(["lastRating", "lastRank"], (saved) => {
      const prevRating = saved.lastRating || oldRating;
      const prevRank = saved.lastRank || "";

      if (newRating !== prevRating) {
        const msg =
          newRating > prevRating
            ? `🎉 Congrats! Rating increased from ${prevRating} → ${newRating}`
            : `💪 Good work! Rating changed from ${prevRating} → ${newRating}`;

        chrome.notifications.create({
          type: "basic",
          iconUrl: "icon.png",
          title: "Codeforces Rating Update",
          message: msg
        });
      }

      getUsersInfo([handle]).then(info => {
        if (info.status === "OK") {
          const user = info.result[0];
          const newRank = user.rank || "Unrated";
          if (newRank !== prevRank) {
            chrome.notifications.create({
              type: "basic",
              iconUrl: "icon.png",
              title: "🎨 Rank Change!",
              message: `You are now ${newRank} (${newRating})`
            });
          }
          chrome.storage.local.set({
            lastRating: newRating,
            lastRank: newRank
          });
        }
      });
    });
  } catch (err) {
    console.error("Rating check failed ❌", err);
  }
}
