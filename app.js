document.addEventListener("DOMContentLoaded", () => {
  const postsList = document.getElementById("posts-list");
  const form = document.getElementById("new-post-form");
  const titleInput = document.getElementById("title");
  const contentInput = document.getElementById("content");

  // Fetch and display posts
  function loadPosts() {
    fetch("/api/posts")
      .then((response) => response.json())
      .then((data) => {
        postsList.innerHTML = data.map(
          (post) => `
            <div class="post">
              <h3>${post.title}</h3>
              <p>${post.content}</p>
            </div>`
        ).join("");
      });
  }

  // Handle form submission
  form.addEventListener("submit", (e) => {
    e.preventDefault();

    const newPost = {
      title: titleInput.value,
      content: contentInput.value,
    };

    fetch("/api/posts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newPost),
    })
      .then((response) => response.json())
      .then((post) => {
        loadPosts(); // Refresh posts
        titleInput.value = "";
        contentInput.value = "";
      });
  });

  loadPosts(); // Load initial posts
});
