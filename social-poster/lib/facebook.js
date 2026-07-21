const GRAPH_VERSION = "v21.0";
const GRAPH_URL = `https://graph.facebook.com/${GRAPH_VERSION}`;

function getAuthUrl(baseUrl) {
  const params = new URLSearchParams({
    client_id: process.env.FACEBOOK_APP_ID,
    redirect_uri: `${baseUrl}/auth/facebook/callback`,
    scope: "pages_show_list,pages_read_engagement,pages_manage_posts",
    response_type: "code",
  });
  return `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${params}`;
}

async function exchangeCodeForToken(code, baseUrl) {
  const params = new URLSearchParams({
    client_id: process.env.FACEBOOK_APP_ID,
    client_secret: process.env.FACEBOOK_APP_SECRET,
    redirect_uri: `${baseUrl}/auth/facebook/callback`,
    code,
  });
  const res = await fetch(`${GRAPH_URL}/oauth/access_token?${params}`);
  const data = await res.json();
  if (data.error) throw new Error(data.error.message);

  // Exchange the short-lived user token for a long-lived one (~60 days),
  // so page tokens derived from it also stay valid long-term.
  const longParams = new URLSearchParams({
    grant_type: "fb_exchange_token",
    client_id: process.env.FACEBOOK_APP_ID,
    client_secret: process.env.FACEBOOK_APP_SECRET,
    fb_exchange_token: data.access_token,
  });
  const longRes = await fetch(`${GRAPH_URL}/oauth/access_token?${longParams}`);
  const longData = await longRes.json();
  if (longData.error) throw new Error(longData.error.message);
  return longData.access_token;
}

async function getUserName(accessToken) {
  const res = await fetch(`${GRAPH_URL}/me?fields=name&access_token=${accessToken}`);
  const data = await res.json();
  if (data.error) throw new Error(data.error.message);
  return data.name;
}

async function getPages(accessToken) {
  const res = await fetch(
    `${GRAPH_URL}/me/accounts?fields=id,name,access_token&limit=100&access_token=${accessToken}`
  );
  const data = await res.json();
  if (data.error) throw new Error(data.error.message);
  return (data.data || []).map((p) => ({ id: p.id, name: p.name, accessToken: p.access_token }));
}

async function postPhoto(pageId, pageAccessToken, fileBuffer, filename, mimetype, caption) {
  const form = new FormData();
  form.append("source", new Blob([fileBuffer], { type: mimetype }), filename);
  form.append("caption", caption);
  form.append("access_token", pageAccessToken);

  const res = await fetch(`${GRAPH_URL}/${pageId}/photos`, {
    method: "POST",
    body: form,
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error.message);
  return data; // { id, post_id }
}

module.exports = { getAuthUrl, exchangeCodeForToken, getUserName, getPages, postPhoto };
