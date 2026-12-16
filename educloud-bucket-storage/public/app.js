const $ = (id) => document.getElementById(id);
let token = sessionStorage.getItem("educloud_token") || "";
let buckets = [];
let activeBucket = null;
let activeFolder = "";
let toastTimer;

function notify(message) {
  const el = $("toast"); el.textContent = message; el.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 2800);
}
async function api(url, options = {}) {
  const headers = { ...(options.headers || {}), Authorization: `Bearer ${token}` };
  const response = await fetch(url, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) { logout(); throw new Error(data.error || "Silakan login kembali."); }
  if (!response.ok) throw new Error(data.error || "Permintaan gagal.");
  return data;
}
function showApp() { $("loginView").classList.add("hidden"); $("appView").classList.remove("hidden"); }
function logout() {
  token = ""; sessionStorage.removeItem("educloud_token");
  $("appView").classList.add("hidden"); $("loginView").classList.remove("hidden");
}
$("loginForm").addEventListener("submit", async e => {
  e.preventDefault(); $("loginError").textContent = "";
  try {
    const result = await fetch("/api/login", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({username:$("username").value,password:$("password").value}) });
    const data = await result.json();
    if (!result.ok) throw new Error(data.error);
    token = data.token; sessionStorage.setItem("educloud_token", token);
    showApp(); await loadBuckets();
  } catch (err) { $("loginError").textContent = err.message; }
});
$("logoutBtn").addEventListener("click", logout);

async function loadBuckets(selectId) {
  const data = await api("/api/buckets"); buckets = data.buckets; renderBucketList();
  if (selectId) activeBucket = buckets.find(b => b.id === selectId) || null;
  else if (activeBucket) activeBucket = buckets.find(b => b.id === activeBucket.id) || null;
  if (!activeBucket && buckets.length) activeBucket = buckets[0];
  if (activeBucket) await openBucket(activeBucket.id);
  else $("workspace").innerHTML = '<div class="empty">Belum ada bucket. Klik “Buat bucket” untuk menambahkan.</div>';
}
function renderBucketList() {
  $("bucketList").innerHTML = buckets.map(b => `
    <button class="bucket-item ${activeBucket?.id===b.id?'active':''}" data-id="${b.id}">
      <span>▣ &nbsp;${escapeHTML(b.name)}</span><span class="count">${b.fileCount}</span>
    </button>`).join("");
  document.querySelectorAll(".bucket-item").forEach(btn => btn.addEventListener("click", () => openBucket(btn.dataset.id)));
}
async function openBucket(id) {
  activeBucket = buckets.find(b => b.id === id); activeFolder = "";
  if (!activeBucket) return;
  renderBucketList(); $("pageTitle").textContent = activeBucket.name;
  $("pageSubtitle").textContent = activeBucket.description || "Kelola file dan folder dalam bucket ini.";
  await renderWorkspace();
}
async function renderWorkspace() {
  const data = await api(`/api/buckets/${encodeURIComponent(activeBucket.id)}/files?folder=${encodeURIComponent(activeFolder)}`);
  const files = data.files;
  const folderCards = activeFolder ? "" : (activeBucket.folders || []).map(folder => `
    <button class="folder-card" data-folder="${escapeHTML(folder)}"><span class="folder-icon">📁</span><span><b>${escapeHTML(folder)}</b><small>Buka folder</small></span></button>`).join("");
  $("workspace").innerHTML = `
    <div class="workspace-head"><div><h2>${escapeHTML(activeFolder || activeBucket.name)}</h2><p>${activeFolder ? "Isi folder yang dipilih" : "Kelola folder dan dokumen pada bucket ini."}</p></div>
      <div class="actions">
        <button id="newFolderBtn" class="btn">＋ Folder Baru</button>
        <button id="uploadBtn" class="btn green">↑ Unggah File</button>
        <button id="deleteBucketBtn" class="btn danger">Hapus Bucket</button>
        <input id="fileInput" type="file" multiple accept=".pdf,.docx,.xlsx,.jpg,.jpeg" hidden>
      </div>
    </div>
    <div class="crumbs"><button id="rootFolderBtn" class="crumb-button" type="button">Semua folder</button> / <b>${escapeHTML(activeBucket.name)}</b>${activeFolder ? " / "+escapeHTML(activeFolder) : ""}</div>
    <div id="dropzone" class="dropzone"><strong>Tarik dan letakkan file di sini</strong>atau klik tombol Unggah File · PDF, DOCX, XLSX, JPG · Maksimal 20 MB per file</div>
    ${folderCards ? `<div class="folder-grid">${folderCards}</div>` : ""}
    <div class="section-title">File ${activeFolder ? "dalam folder" : "di root bucket"} (${files.length})</div>
    ${files.length ? `<table class="file-table"><thead><tr><th>Nama file</th><th>Format</th><th>Ukuran</th><th>Terakhir diubah</th><th>Aksi</th></tr></thead><tbody>
      ${files.map(f => `<tr><td class="file-name">▤ &nbsp;${escapeHTML(displayName(f.name))}</td><td><span class="file-type">${escapeHTML(ext(f.name))}</span></td><td>${formatSize(f.size)}</td><td>${new Date(f.modifiedAt).toLocaleDateString("id-ID")}</td><td><button class="btn preview-btn" data-file="${encodeURIComponent(f.path)}" data-bucket="${activeBucket.id}">Lihat</button> <button class="btn download-btn" data-file="${encodeURIComponent(f.path)}">Unduh</button> <button class="btn danger delete-file-btn" data-file="${encodeURIComponent(f.path)}">Hapus</button></td></tr>`).join("")}
    </tbody></table>` : `<div class="empty">Folder ini masih kosong. Unggah file atau pilih folder lain.</div>`}
  `;
  $("rootFolderBtn").addEventListener("click", () => { activeFolder = ""; renderWorkspace(); });
  document.querySelectorAll(".folder-card").forEach(btn => btn.addEventListener("click", () => { activeFolder = btn.dataset.folder; renderWorkspace(); }));
  $("newFolderBtn").addEventListener("click", createFolder);
  $("uploadBtn").addEventListener("click", () => $("fileInput").click());
  $("fileInput").addEventListener("change", e => uploadFiles(e.target.files));
  $("deleteBucketBtn").addEventListener("click", deleteBucket);
  $("dropzone").addEventListener("dragover", e => { e.preventDefault(); $("dropzone").classList.add("drag"); });
  $("dropzone").addEventListener("dragleave", () => $("dropzone").classList.remove("drag"));
  $("dropzone").addEventListener("drop", e => { e.preventDefault(); $("dropzone").classList.remove("drag"); uploadFiles(e.dataTransfer.files); });
  document.querySelectorAll(".preview-btn").forEach(btn => btn.addEventListener("click", () => previewFile(decodeURIComponent(btn.dataset.file), btn.dataset.bucket)));
  document.querySelectorAll(".download-btn").forEach(btn => btn.addEventListener("click", () => downloadFile(decodeURIComponent(btn.dataset.file))));
  document.querySelectorAll(".delete-file-btn").forEach(btn => btn.addEventListener("click", () => deleteFile(decodeURIComponent(btn.dataset.file))));
}
async function createFolder() {
  const name = prompt("Masukkan nama folder baru:");
  if (!name) return;
  try { await api(`/api/buckets/${activeBucket.id}/folders`, {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name})}); notify("Folder berhasil dibuat."); await loadBuckets(activeBucket.id); }
  catch(e){notify(e.message);}
}
async function uploadFiles(fileList) {
  const files = [...(fileList || [])]; if (!files.length) return;
  const form = new FormData(); form.append("folder", activeFolder); files.forEach(file => form.append("files", file));
  try {
    const result = await api(`/api/buckets/${activeBucket.id}/upload`, {method:"POST",body:form});
    notify(result.message); await loadBuckets(activeBucket.id);
  } catch(e){notify(e.message);}
}
async function deleteBucket() {
  if (!confirm(`Yakin ingin menghapus ${activeBucket.name} beserta seluruh file di dalamnya?`)) return;
  try { const id = activeBucket.id; const result = await api(`/api/buckets/${id}`, {method:"DELETE"}); activeBucket = null; notify(result.message); await loadBuckets(); }
  catch(e){notify(e.message);}
}
async function deleteFile(file) {
  if (!confirm("Hapus file ini?")) return;
  try { const result = await api(`/api/buckets/${activeBucket.id}/files`,{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({file})}); notify(result.message); await loadBuckets(activeBucket.id); }
  catch(e){notify(e.message);}
}
async function downloadFile(file, bucketId = activeBucket.id) {
  try {
    const response = await fetch(`/api/buckets/${encodeURIComponent(bucketId)}/download?file=${encodeURIComponent(file)}`,{headers:{Authorization:`Bearer ${token}`}});
    if (!response.ok) throw new Error("File gagal diunduh.");
    const blob = await response.blob(); const url = URL.createObjectURL(blob); const a = document.createElement("a");
    a.href = url; a.download = file.split("/").pop(); a.click(); URL.revokeObjectURL(url);
  } catch(e){notify(e.message);}
}
$("createBucketBtn").addEventListener("click", async () => {
  const name = prompt("Nama bucket baru (contoh: penelitian):"); if (!name) return;
  try { const result = await api("/api/buckets",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name})}); notify("Bucket berhasil dibuat."); await loadBuckets(result.bucket.id); }
  catch(e){notify(e.message);}
});
$("searchInput").addEventListener("input", async e => {
  const q = e.target.value.trim();
  if (!q) { if (activeBucket) renderWorkspace(); return; }
  try {
    const data = await api(`/api/search?q=${encodeURIComponent(q)}`);
    $("workspace").innerHTML = `<div class="workspace-head"><div><h2>Hasil pencarian</h2><p>${data.results.length} hasil untuk “${escapeHTML(q)}”</p></div></div>
      ${data.results.length ? `<table class="file-table"><thead><tr><th>Nama file</th><th>Bucket</th><th>Folder</th><th>Ukuran</th><th>Aksi</th></tr></thead><tbody>${data.results.map(f=>`<tr><td class="file-name">▤ ${escapeHTML(displayName(f.name))}</td><td>${escapeHTML(f.bucketName)}</td><td>${escapeHTML(f.folder || "Root")}</td><td>${formatSize(f.size)}</td><td><button class="btn search-preview-btn" data-file="${encodeURIComponent(f.path)}" data-bucket="${f.bucketId}">Lihat</button> <button class="btn search-download-btn" data-file="${encodeURIComponent(f.path)}" data-bucket="${f.bucketId}">Unduh</button></td></tr>`).join("")}</tbody></table>` : '<div class="empty">Tidak ada file yang cocok dengan kata kunci.</div>'}`;
    document.querySelectorAll(".search-preview-btn").forEach(btn => btn.addEventListener("click", () => previewFile(decodeURIComponent(btn.dataset.file), btn.dataset.bucket)));
    document.querySelectorAll(".search-download-btn").forEach(btn => btn.addEventListener("click", () => downloadFile(decodeURIComponent(btn.dataset.file), btn.dataset.bucket)));
  } catch(err){notify(err.message);}
});
async function previewFile(file, bucketId) {
  const extension = file.split(".").pop().toLowerCase();
  const modal = $("previewModal"), body = $("previewBody");
  $("previewTitle").textContent = `Pratinjau: ${displayName(file.split("/").pop())}`;
  modal.classList.remove("hidden");
  if (!["pdf", "jpg", "jpeg"].includes(extension)) {
    body.innerHTML = `<div class="empty">Format ${escapeHTML(extension.toUpperCase())} belum dapat ditampilkan langsung di browser. Silakan gunakan tombol Unduh.</div>`;
    return;
  }
  body.innerHTML = '<div class="empty">Memuat pratinjau...</div>';
  try {
    const response = await fetch(`/api/buckets/${encodeURIComponent(bucketId)}/preview?file=${encodeURIComponent(file)}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) { const err = await response.json().catch(() => ({})); throw new Error(err.error || "Pratinjau gagal dibuka."); }
    const blob = await response.blob(); const url = URL.createObjectURL(blob);
    body.innerHTML = extension === "pdf" ? `<iframe class="preview-frame" title="Pratinjau PDF" src="${url}"></iframe>` : `<img class="preview-image" alt="Pratinjau gambar" src="${url}">`;
    body.dataset.objectUrl = url;
  } catch (err) { body.innerHTML = `<div class="empty">${escapeHTML(err.message)}</div>`; }
}
function closePreview() {
  const body = $("previewBody"); if (body.dataset.objectUrl) URL.revokeObjectURL(body.dataset.objectUrl);
  body.dataset.objectUrl = ""; body.innerHTML = ""; $("previewModal").classList.add("hidden");
}
$("closePreviewBtn").addEventListener("click", closePreview);
$("previewModal").addEventListener("click", e => { if (e.target.id === "previewModal") closePreview(); });
function escapeHTML(value){return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function displayName(name){return name.replace(/^\d+-[a-f0-9]+-/,"");}
function ext(name){return name.split(".").pop().toUpperCase();}
function formatSize(bytes){if(bytes<1024)return `${bytes} B`;if(bytes<1048576)return `${(bytes/1024).toFixed(1)} KB`;return `${(bytes/1048576).toFixed(1)} MB`;}
if (token) { showApp(); loadBuckets().catch(() => logout()); }
