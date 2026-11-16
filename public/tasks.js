// The six test tasks. People and AI visitors do the same ones.
// Each has a version that works, one that's confusing but possible, and one that's broken.
(function (root) {
  const TASKS = {
    cart: ["/sites/shop/", "Add one “Jelly Keyboard” to your cart.", "Adds it, but says nothing for 4 seconds", "The button does nothing"],
    two: ["/sites/product/", "Set the quantity to 2, then add the item to your cart.", "Needs a colour, chosen further down the page", "The button does nothing"],
    price: ["/sites/shop/", "Find the cheapest thing that’s on sale.", "Shows discounts, not final prices", "“See price” does nothing"],
    date: ["/sites/blog/", "Find the post about failure, and the date it was posted.", "The date is behind a “Details” link", "Older posts won’t open"],
    message: ["/sites/blog/", "Send the blog’s owner a message. Make up all the details.", "Phone needs 10 digits, but it only says “Invalid input”", "Always says “Something went wrong”"],
    list: ["/sites/todo/", "Add three things to the list, tick one off, then show only the finished ones.", "“Completed” is called “Archive”", "The filters do nothing"],
  };
  root.MisclickTasks = { TASKS, VERSIONS: ["works", "confusing", "broken"] };
  if (typeof module !== "undefined") module.exports = root.MisclickTasks;
})(typeof self !== "undefined" ? self : globalThis);
