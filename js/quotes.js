/* ============================================================
   Cofus — quotes library
   ============================================================ */

export const QUOTE_CATEGORIES = ["All", "Motivational", "Inspirational", "Self Care", "Gratitude"];

export const QUOTES = [
  { content: "Turn obstacles into opportunities", author: null, tags: ["Motivational"] },
  { content: "Loving yourself is healing the world", author: null, tags: ["Self Care"] },
  { content: "Small steps still move you forward", author: null, tags: ["Motivational"] },
  { content: "Progress, not perfection", author: null, tags: ["Motivational"] },
  { content: "You do not have to see the whole staircase, just take the first step", author: "Martin Luther King Jr.", tags: ["Inspirational"] },
  { content: "The secret of getting ahead is getting started", author: "Mark Twain", tags: ["Motivational"] },
  { content: "Almost everything will work again if you unplug it for a few minutes, including you", author: "Anne Lamott", tags: ["Self Care"] },
  { content: "What you do today can improve all your tomorrows", author: "Ralph Marston", tags: ["Motivational"] },
  { content: "Rest is not a reward for finished work, it is part of the work", author: null, tags: ["Self Care"] },
  { content: "Gratitude turns what we have into enough", author: null, tags: ["Gratitude"] },
  { content: "Focus on being productive instead of busy", author: "Tim Ferriss", tags: ["Motivational"] },
  { content: "It always seems impossible until it's done", author: "Nelson Mandela", tags: ["Inspirational"] },
  { content: "One day or day one. You decide", author: null, tags: ["Motivational"] },
  { content: "Your calm mind is the ultimate weapon against your challenges", author: "Bryant McGill", tags: ["Self Care"] },
  { content: "Be where your feet are", author: null, tags: ["Self Care"] },
  { content: "The quieter you become, the more you can hear", author: "Ram Dass", tags: ["Inspirational"] },
  { content: "Enjoy the little things, for one day you may look back and realize they were the big things", author: "Robert Brault", tags: ["Gratitude"] },
  { content: "Start where you are. Use what you have. Do what you can", author: "Arthur Ashe", tags: ["Inspirational"] },
  { content: "Energy flows where attention goes", author: null, tags: ["Motivational"] },
  { content: "Nothing will work unless you do", author: "Maya Angelou", tags: ["Motivational"] },
  { content: "Breathe. You are exactly where you need to be", author: null, tags: ["Self Care"] },
  { content: "Great things are done by a series of small things brought together", author: "Vincent van Gogh", tags: ["Inspirational"] },
  { content: "Discipline is choosing between what you want now and what you want most", author: "Abraham Lincoln", tags: ["Motivational"] },
  { content: "The best way out is always through", author: "Robert Frost", tags: ["Inspirational"] },
  { content: "Slowness is a form of attention", author: null, tags: ["Self Care"] },
  { content: "Be thankful for what you have; you'll end up having more", author: "Oprah Winfrey", tags: ["Gratitude"] },
  { content: "Do the hard things first, the day gets lighter", author: null, tags: ["Motivational"] },
  { content: "Nothing is impossible. The word itself says I'm possible", author: "Audrey Hepburn", tags: ["Inspirational"] },
  { content: "Your future is created by what you do today, not tomorrow", author: "Robert Kiyosaki", tags: ["Motivational"] },
  { content: "There is virtue in work and there is virtue in rest", author: "Alan Cohen", tags: ["Self Care"] },
  { content: "Little by little, one travels far", author: "J. R. R. Tolkien", tags: ["Inspirational"] },
  { content: "What we think, we become", author: "Buddha", tags: ["Inspirational"] },
  { content: "A grateful heart is a beginning of greatness", author: "James E. Faust", tags: ["Gratitude"] },
  { content: "Do something today that your future self will thank you for", author: null, tags: ["Motivational"] },
  { content: "The mind is everything. What you think you become", author: "Buddha", tags: ["Inspirational"] },
  { content: "You do not have to be good to be worthy of rest", author: null, tags: ["Self Care"] },
  { content: "Let the beauty of what you love be what you do", author: "Rumi", tags: ["Inspirational"] },
  { content: "Gratitude helps you grow and expand", author: null, tags: ["Gratitude"] },
  { content: "Focus on the step in front of you, not the whole staircase", author: null, tags: ["Motivational"] },
  { content: "Your only limit is the one you set yourself", author: null, tags: ["Motivational"] },
  { content: "Take it one page at a time", author: null, tags: ["Self Care"] },
  { content: "The journey of a thousand miles begins with a single step", author: "Lao Tzu", tags: ["Inspirational"] },
  { content: "Today is a good day to have a good day", author: null, tags: ["Gratitude"] },
  { content: "Slow progress is still progress", author: null, tags: ["Motivational"] },
];

export function quotePool(category = "All") {
  if (!category || category === "All") return QUOTES;
  const pool = QUOTES.filter((quote) => quote.tags.includes(category));
  return pool.length ? pool : QUOTES;
}

export function quoteForToday(category = "All", salt = 0) {
  const pool = quotePool(category);
  const now = new Date();
  const dayIndex =
    Math.floor(
      (Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000) * 7 +
        salt * 13
    ) % pool.length;
  return pool[dayIndex];
}

export function msUntilNextMidnight(from = new Date()) {
  const next = new Date(from);
  next.setHours(24, 0, 0, 0);
  return next.getTime() - from.getTime();
}
