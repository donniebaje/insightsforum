const express = require("express");
const app = express();
const port = 3000;

// In-memory store for posts
let posts = [
  { id: 1, title: "Welcome to the Forum", content: "This is your first post!" }
];

// Middleware
app.use(express.json());
app.use(express.static('client/public'));

// Routes
app.get("/api/posts", (req, res) => {
  res.json(posts);
});

app.post("/api/posts", (req, res) => {
  const { title, content } = req.body;
  const newPost = { id: posts.length + 1, title, content };
  posts.push(newPost);
  res.status(201).json(newPost);
});

// Starting the server
app.listen(port, () => {
  console.log(`Server running on http://localhost:${port}`);
});
