const API = "https://api.linkedin.com/v2";

// Organization (company page) posting requires LinkedIn's Community Management
// API product, which needs a separate approval from LinkedIn. Off by default.
const ORG_SCOPE_ENABLED = process.env.LINKEDIN_ENABLE_ORG_POSTING === "true";

function getAuthUrl(baseUrl) {
  const scopes = ["openid", "profile", "w_member_social"];
  if (ORG_SCOPE_ENABLED) scopes.push("r_organization_admin", "w_organization_social");

  const params = new URLSearchParams({
    response_type: "code",
    client_id: process.env.LINKEDIN_CLIENT_ID,
    redirect_uri: `${baseUrl}/auth/linkedin/callback`,
    scope: scopes.join(" "),
  });
  return `https://www.linkedin.com/oauth/v2/authorization?${params}`;
}

async function exchangeCodeForToken(code, baseUrl) {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: `${baseUrl}/auth/linkedin/callback`,
    client_id: process.env.LINKEDIN_CLIENT_ID,
    client_secret: process.env.LINKEDIN_CLIENT_SECRET,
  });
  const res = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error_description || data.error);
  return { accessToken: data.access_token, expiresIn: data.expires_in };
}

async function getProfile(accessToken) {
  const res = await fetch(`${API}/userinfo`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error_description || data.error);
  return { urn: `urn:li:person:${data.sub}`, name: data.name };
}

async function getOrganizations(accessToken) {
  if (!ORG_SCOPE_ENABLED) return [];
  const params = new URLSearchParams({
    q: "roleAssignee",
    role: "ADMINISTRATOR",
    projection: "(elements*(organization~(localizedName),organization,role,state))",
  });
  const res = await fetch(`${API}/organizationAcls?${params}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error_description || data.error || "Failed to list organizations");
  return (data.elements || [])
    .filter((el) => el.state === "APPROVED")
    .map((el) => ({
      id: el.organization,
      urn: el.organization,
      name: el["organization~"]?.localizedName || el.organization,
    }));
}

async function postImage(accessToken, authorUrn, fileBuffer, mimetype, caption) {
  // 1. Register the image upload
  const registerRes = await fetch(`${API}/assets?action=registerUpload`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "X-Restli-Protocol-Version": "2.0.0",
    },
    body: JSON.stringify({
      registerUploadRequest: {
        recipes: ["urn:li:digitalmediaRecipe:feedshare-image"],
        owner: authorUrn,
        serviceRelationships: [
          { relationshipType: "OWNER", identifier: "urn:li:userGeneratedContent" },
        ],
      },
    }),
  });
  const registerData = await registerRes.json();
  if (registerData.serviceErrorCode || registerData.status >= 400) {
    throw new Error(registerData.message || "LinkedIn upload registration failed");
  }
  const uploadUrl =
    registerData.value.uploadMechanism["com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest"]
      .uploadUrl;
  const asset = registerData.value.asset;

  // 2. Upload the raw image bytes
  const uploadRes = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": mimetype,
    },
    body: fileBuffer,
  });
  if (!uploadRes.ok) throw new Error(`LinkedIn image upload failed (${uploadRes.status})`);

  // 3. Create the post referencing the uploaded asset
  const postRes = await fetch(`${API}/ugcPosts`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "X-Restli-Protocol-Version": "2.0.0",
    },
    body: JSON.stringify({
      author: authorUrn,
      lifecycleState: "PUBLISHED",
      specificContent: {
        "com.linkedin.ugc.ShareContent": {
          shareCommentary: { text: caption },
          shareMediaCategory: "IMAGE",
          media: [{ status: "READY", media: asset }],
        },
      },
      visibility: { "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC" },
    }),
  });
  const postData = await postRes.json();
  if (!postRes.ok) throw new Error(postData.message || "LinkedIn post failed");
  return postData;
}

module.exports = { getAuthUrl, exchangeCodeForToken, getProfile, getOrganizations, postImage };
