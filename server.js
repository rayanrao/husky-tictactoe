// server.js — your web server
// Run it with:  npm start

const express = require("express");   // load the Express add-on

const app = express();                 // create your server app
const PORT = process.env.PORT || 3000; // which "door" to listen on (3000 while building)

// Rule 1: send the game files (everything in "public") to the browser
app.use(express.static("public"));

// Rule 2: when someone visits /api/hello, run this code
app.get("/api/hello", (req, res) => {
  console.log("Someone visited /api/hello");   // prints in YOUR terminal
  res.json({ message: "Hello from your server!" });
});

// Start listening for visitors
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});