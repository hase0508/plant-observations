import { icon, mountIcons } from "./icons.js";
import { escape } from "./views.js";

const $ = id => document.getElementById(id);
const categories = { bug: "バグ", suggestion: "提案", opinion: "意見" };
const date = value => new Date(value).toLocaleString("ja-JP", { dateStyle: "short", timeStyle: "short" });
const map = L.map("map").setView([35.8, 138.9], 5);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
}).addTo(map);
const points = L.layerGroup().addTo(map);
let posts = [], selected, postPage = 0, busy = false;

async function api(operation, args = {}) {
  const response = await fetch("/admin/" + operation, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(args),
  });
  const result = await response.json();
  if (response.status === 401) throw new Error("管理者用の起動ファイルから開いてください。");
  if (!response.ok) throw new Error(result.error || "接続できませんでした。");
  return result.data;
}

async function run(task) {
  if (busy) return;
  busy = true;
  $("status").textContent = "処理中…";
  try {
    $("status").textContent = await task() || "更新しました";
  } catch (error) {
    $("status").textContent = error.message;
    if ($("detail").open) alert(error.message);
  } finally {
    busy = false;
  }
}

function show(html) {
  $("content").innerHTML = html;
  if (!$("detail").open) $("detail").showModal();
  $("detail").scrollTop = 0;
}

function card(title, description, open) {
  const row = document.createElement("div");
  row.className = "card";
  row.innerHTML = `<button><strong>${escape(title)}</strong><span class="meta">${escape(description)}</span></button>`;
  row.firstChild.onclick = open;
  return row;
}

async function remove(operation, id, message) {
  if (!confirm(message)) return;
  await run(async () => {
    await api(operation, { id });
    $("detail").close();
    await refresh();
    return "削除しました。";
  });
}

function showPost(post) {
  show(`<h2>${escape(post.common_name || "未識別")}</h2>
    <img src="${escape(post.photo)}" alt="観察写真">
    <p>${escape(post.scientific_name)}\n${escape(post.username)} · ${escape(post.observed_day)}</p>
    <button class="danger" id="removePost">投稿と写真を削除</button>`);
  $("removePost").onclick = () => remove("deleteObservation", post.id, "この投稿と写真を削除しますか？");
}

function showPosts(items) {
  show("<h2>投稿一覧</h2>");
  for (const post of items) {
    const label = post.public_latitude === null ? " · 位置非公開" : "";
    $("content").append(card(post.common_name || "未識別", post.username + " · " + post.observed_day + label, () => showPost(post)));
  }
  if (!items.length) $("content").append("投稿はありません。");
}

async function loadPosts(page) {
  const { items, total } = await api("observations", { page });
  posts = page ? posts.concat(items) : items;
  postPage = page;
  $("posts").textContent = "投稿一覧 " + posts.length + " / " + total;
  $("morePosts").hidden = posts.length >= total;
  points.clearLayers();
  const places = new Map();
  for (const post of posts) {
    if (post.public_latitude === null) continue;
    const key = post.public_latitude + "," + post.public_longitude;
    if (!places.has(key)) places.set(key, []);
    places.get(key).push(post);
  }
  for (const group of places.values()) {
    const first = group[0];
    const marker = L.divIcon({ className: "point", iconSize: [32, 32], html: group.length > 1 ? String(group.length) : icon("leaf") });
    L.marker([first.public_latitude, first.public_longitude], { icon: marker, title: first.common_name || "観察投稿" })
      .addTo(points).on("click", () => group.length === 1 ? showPost(first) : showPosts(group));
  }
  if (!page && places.size) map.fitBounds(points.getLayers().map(marker => marker.getLatLng()), { maxZoom: 10, padding: [50, 50] });
}

async function review(action) {
  const { request, post } = selected;
  const name = $("correctedName")?.value;
  if (action !== "ai" && !confirm(action === "reject" ? "この提案を却下しますか？" : name + " に変更しますか？")) return;
  await run(async () => {
    const message = await api("review", { id: request.id, expected: post.species_id, action, name });
    $("detail").close();
    await refresh();
    return message;
  });
}

async function selectRequest(request, row) {
  const post = await api("observation", { id: request.observation_id });
  selected = { request, post };
  $("corrections").querySelector(".selected")?.classList.remove("selected");
  row.classList.add("selected");
  $("ai").disabled = !request.proposed_name;
  if (post.public_latitude !== null) map.setView([post.public_latitude, post.public_longitude], 12);
  show(`<h2>修正提案</h2><img src="${escape(post.photo)}" alt="観察写真">
    <p>現在の学名　${escape(post.scientific_name || "未識別")}</p>
    <p>提案　${escape(request.proposal)}</p><p>理由　${escape(request.reason)}</p>
    <label>修正後の学名<input id="correctedName" maxlength="120" value="${escape(request.proposed_name)}"></label>
    <div class="actions"><button id="apply" class="primary">手動で反映</button><button id="reject">却下</button>
    ${request.proposed_name ? '<button id="check">AIチェック</button>' : ""}</div>
    <p class="meta">${request.proposed_name ? "AIは提案された学名と第一候補が一致し、スコアが80%以上の場合だけ反映します。" : "学名の指定がない提案です。手動で確認してください。"}</p>`);
  $("apply").onclick = () => review("manual");
  $("reject").onclick = () => review("reject");
  if ($("check")) $("check").onclick = () => review("ai");
}

async function loadQueue(queue, page = 0) {
  const { items, total } = await api("list", { queue, page });
  const stack = $(queue);
  $(queue + "Count").textContent = total;
  if (!page) stack.replaceChildren();
  if (!total) stack.innerHTML = '<p class="empty">新着はありません</p>';
  for (const item of items) {
    const author = item.profiles?.username || "投稿者";
    const info = author + " · " + date(item.created_at);
    if (queue === "corrections") {
      const row = card(item.proposed_name || item.proposal, info, () => run(() => selectRequest(item, row)));
      stack.append(row);
    } else {
      const label = categories[item.category] + " · " + info;
      const row = card(item.title, label, () => show(`<h2>${escape(item.title)}</h2><p class="meta">${escape(label)}</p><p>${escape(item.body)}</p>`));
      const trash = document.createElement("button");
      trash.className = "danger";
      trash.setAttribute("aria-label", "フィードバックを削除");
      trash.innerHTML = icon("trash");
      trash.onclick = () => remove("deleteFeedback", item.id, "このフィードバックを削除しますか？");
      row.append(trash);
      stack.append(row);
    }
  }
  if ((page + 1) * 40 < total) {
    const more = document.createElement("button");
    more.textContent = "さらに表示";
    more.onclick = () => run(async () => { await loadQueue(queue, page + 1); more.remove(); });
    stack.append(more);
  }
}

async function refresh() {
  selected = null;
  $("ai").disabled = true;
  await Promise.all([loadPosts(0), loadQueue("corrections"), loadQueue("feedback")]);
}

mountIcons();
$("refresh").onclick = () => run(refresh);
$("morePosts").onclick = () => run(() => loadPosts(postPage + 1));
$("posts").onclick = () => showPosts(posts);
$("close").onclick = () => $("detail").close();
$("ai").onclick = () => review("ai");
run(async () => {
  const code = location.hash.slice(1);
  if (code) {
    history.replaceState(null, "", "/");
    await api("connect", { code });
  }
  await refresh();
});
