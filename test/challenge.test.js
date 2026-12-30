import assert from 'node:assert/strict';
import test from 'node:test';
import { closes, isIts, isEducational, readDays, readOpen, timeLeft } from '../src/shared/challenge.js';
import { Challenge } from '../src/main/challenge.js';
import { readTitle as read } from '../src/main/titles.js';

const video = (title, more) => ({ url: 'https://www.youtube.com/watch?v=abc', title: `${title} - YouTube`, ...more });
const why = (page, open = []) => closes(page, open, read)?.why ?? null;
const at = (url, title = 'x') => why({ url, title });

test('every lecture of MIT 6.002 stays open, by its title alone', () => {
  for (const n of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '9B', '10', '11', '12', '13', '14', '15', '15b', '16', '17', '18', '19', '20', '21', '22', '23', '24', '25']) {
    const title = `Lec ${n} | MIT 6.002 Circuits and Electronics, Spring 2007`;
    assert.equal(why(video(title)), null, title);
    for (const category of ['Education', 'Science & Technology', 'People & Blogs', 'Entertainment']) assert.equal(why(video(title, { category })), null, `${title}, ${category}`);
  }
  for (const t of ['Lecture 1: Introduction and Lumped Abstraction', '6.002x Circuits and Electronics: node method', 'MIT 6.002x: Small signal analysis', 'Circuits and Electronics 1: Basic Circuit Analysis']) assert.equal(why(video(t)), null, t);
});
test('lectures and courses stay open, on AI too', () => {
  for (const t of ['1. Introduction to Algorithms', '21. Periodic Lattices Part 2', 'L2.3 Mach-Zehnder interferometers and beam splitters.', '15.2.7 Worked Examples: Beta Junkyard', 'R18. Quiz 2 Review', 'Rec 3 | MIT 6.01SC Introduction to Electrical Engineering and Computer Science I, Spring 2011',
    'Stanford CS229: Machine Learning Full Course taught by Andrew Ng', 'MIT Introduction to Deep Learning | 6.S191', 'MIT 6.034 Artificial Intelligence, Fall 2010: 12a: Neural Nets', 'Lecture 3: Will AI take our jobs? The economics of automation', 'Let\'s build GPT: from scratch, in code, lecture 7',
    'Kirchhoff\'s Voltage Law - KVL Circuits, Loop Rule & Ohm\'s Law - Series Circuits, Physics', 'Thevenin\'s theorem explained with solved examples', 'Op-Amp: Gain Bandwidth Product and Frequency Response', 'Physics - Gauss\' Law (5 of 11) Infinite Plane Sheet of a Charge', 'Linear algebra, lecture 1', 'Python for Beginners: Full Course',
    'Variance of a population | Descriptive statistics | Probability and Statistics | Khan Academy', 'Mod-01 Lec-37 Reaction Dynamics', 'CS50x 2026 - Lecture 0 - Scratch', 'Nuclear Physics: Crash Course Physics #45']) assert.equal(why(video(t)), null, t);
});
test('videos that explain something stay open, by their title alone', () => {
  for (const t of ['How Electricity Actually Works', 'The Most Misunderstood Concept in Physics', 'What If The Earth Stopped Spinning?', 'The Immune System Explained I – Bacteria Infection', 'How a Car Engine Works', 'Can you solve the prisoner hat riddle?', 'How does your brain respond to pain?', 'But what is a neural network?', 'Git Explained in 100 Seconds',
    'Why Is Switzerland So Rich? Economics', 'How Do Airplanes Fly?', 'Arduino Tutorial 1: Setting Up and Programming', 'Learn Spanish in 30 minutes', 'Music Theory: Chords explained', 'Blender Beginner Tutorial - Donut', 'How the Pyramids Were Really Built', 'World War II Explained in 15 Minutes']) assert.equal(why(video(t)), null, t);
  // A title that says nothing needs the category or the channel.
  assert.equal(why(video('Turning a Sphere Inside Out')), 'video');
  assert.equal(why(video('Turning a Sphere Inside Out', { category: 'Education' })), null);
  assert.equal(why(video('The ENTIRE History of Rome', { category: 'Education' })), null);
  assert.equal(why(video('We Need To Talk About This', { category: 'Education', channel: 'Some Lab' })), 'video');
  assert.equal(why(video('We Need To Talk About This', { category: 'Education', channel: 'Some Lab', tags: ['physics', 'quantum mechanics', 'science', 'particle physics', 'how do magnets work'] })), null);
  assert.equal(why(video('How Do Airplanes Fly?', { category: 'Gaming', channel: 'Some Gamer', tags: ['minecraft', 'gameplay', 'funny moments'] })), 'video');
  assert.equal(why(video('The Egg - A Short Story')), 'video');
  assert.equal(why(video('The Egg - A Short Story', { category: 'Education', channel: 'Kurzgesagt – In a Nutshell' })), null);
});
test('sounding clever is not enough', () => {
  for (const t of ['The Rise and Fall of Vine', 'Why The Marvel Universe Failed', 'What Happened to PewDiePie?', 'The History of Minecraft Speedrunning', 'Elden Ring Lore Explained', 'Oppenheimer (2023) Explained in 10 Minutes', 'How to Get Rich in Your 20s', 'How To Stop Wasting Your Life', 'AI Is About To End Everything', 'Joe Rogan Experience #2100 - Elon Musk', 'Breaking: Ukraine war latest',
    'I Survived The Deadliest Places On Earth', 'World\'s Strongest Magnet!', 'How Taylor Swift Broke The Internet', '10 Habits That Changed My Life', 'The Deadliest Serial Killer in America', 'Best Laptops of 2026', 'Study With Me 2 Hours', 'Learn Colors with Ice Cream for Kids']) assert.equal(why(video(t)), 'video', t);
});
test('everything else on YouTube is closed', () => {
  for (const t of ['GTA 6 Gameplay', 'he actually did it', 'I Bought The Cheapest House In America', 'The Egg - A Short Story', 'Why Is It So Hard To Make A Movie?', 'lofi hip hop radio - beats to relax/study to', 'One More Time (Official Video)', 'You Are Wasting Your 20s', 'AI will take EVERY job',
    'My mom lectures me about my grades', 'Prank on my professor during lecture', 'Reacting to MIT lectures', 'Top 10 Craziest Lectures Gone Wrong', 'iPhone 18 Review', 'NBA Finals Highlights', 'I Tried MIT for a Day', 'Day in the Life of an MIT Student']) assert.equal(why(video(t)), 'video', t);
  // What YouTube itself says counts against a title that only sounds right, and a channel of lessons counts for one that doesn't.
  assert.equal(why(video('Circuits', { category: 'Music' })), 'video');
  assert.equal(why(video('Week 5, part two')), 'video');
  assert.equal(why(video('Projects and Protoceratops', { category: 'Education', channel: 'CS50' })), null);
  assert.equal(why(video('Fluids', { category: 'Education', channel: 'MIT OpenCourseWare' })), null);
  assert.equal(why(video('Fluids', { category: 'Entertainment', channel: 'MIT OpenCourseWare Fans' })), 'video');
  assert.equal(isEducational({ title: '' }, read), false);
});
test('Reddit and Shorts are closed by their links, whatever they are called', () => {
  for (const u of ['https://www.reddit.com/', 'https://old.reddit.com/r/ECE/comments/1/a', 'https://redd.it/abc', 'https://v.redd.it/abc', 'https://reddit.com/search?q=6.002']) assert.deepEqual(closes({ url: u, title: 'MIT 6.002 lecture 1' }, [], read), { why: 'reddit', sure: true }, u);
  assert.deepEqual(closes({ url: 'https://www.youtube.com/shorts/abc', title: 'MIT lecture 1' }, [], read), { why: 'short', sure: true });
});
test('the way to a lecture stays open, and so does the rest of the web', () => {
  for (const [u, t] of [['https://www.youtube.com/', '(3) YouTube'], ['https://www.youtube.com/@mitocw', 'MIT OpenCourseWare - YouTube'], ['https://www.youtube.com/playlist?list=PL1', 'MIT 6.002 Circuits and Electronics, Spring 2007 - YouTube'], ['https://www.youtube.com/results?search_query=6.002+circuits+lecture', '6.002 circuits lecture - YouTube'], ['https://www.youtube.com/results?search_query=will+ai+take+my+job+lecture', 'x'],
    ['https://ocw.mit.edu/courses/6-002-circuits-and-electronics-spring-2007/resources/lecture-1', 'Lecture 1'], ['https://music.youtube.com/watch?v=abc', 'Song'], ['https://studio.youtube.com/', 'Studio'], ['https://www.netflix.com/', 'Netflix'], ['https://notreddit.com/', 'x'], ['dia://newtab', 'New Tab']]) assert.equal(at(u, t), null, u);
  assert.equal(at('https://www.youtube.com/results?search_query=gta+6+gameplay', 'gta 6 gameplay - YouTube'), 'search');
  assert.equal(at('https://www.youtube.com/gaming', 'Gaming - YouTube'), 'page');
  assert.equal(isIts('https://m.youtube.com/watch?v=a') && isIts('https://youtu.be/a') && isIts('https://np.reddit.com/r/x'), true);
  assert.equal(isIts('https://ocw.mit.edu/') || isIts('about:blank'), false);
});
test('what is left open, by video, playlist, channel and community', () => {
  assert.equal(readOpen('https://youtu.be/dQw4w9WgXcQ?si=1'), 'youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(readOpen(' https://www.youtube.com/watch?v=AbC&list=PL1&index=2 '), 'youtube.com/watch?v=AbC');
  assert.equal(readOpen('https://www.youtube.com/playlist?list=PLabC'), 'youtube.com/playlist?list=PLabC');
  assert.equal(readOpen('youtube.com/@GreatScottLab/videos'), 'youtube.com/@GreatScottLab');
  assert.equal(readOpen('https://www.reddit.com/r/ECE/new'), 'reddit.com/r/ECE');
  assert.equal(readOpen('https://old.reddit.com/r/ECE/comments/1abc/title/'), 'reddit.com/r/ECE/comments/1abc');
  for (const t of ['youtube.com', 'https://www.youtube.com/', 'reddit.com', 'reddit.com/r/', 'https://www.youtube.com/results?search_query=gta', 'youtube.com/shorts', 'physics', '', null, 'https://www.netflix.com/title/1']) assert.equal(readOpen(t), null, String(t));
  const gta = video('GTA 6 Gameplay', { channelKey: 'youtube.com/@Gamer' });
  assert.equal(why(gta, ['youtube.com/@gamer']), null);
  assert.equal(why(gta, ['youtube.com/watch?v=abc']), null);
  assert.equal(why(gta, ['youtube.com/watch?v=abd', 'youtube.com/@other']), 'video');
  assert.equal(why({ ...gta, url: `${gta.url}&list=PL1` }, ['youtube.com/playlist?list=PL1']), null);
  assert.equal(why({ url: 'https://old.reddit.com/r/ece/comments/1', title: 'x' }, ['reddit.com/r/ECE']), null);
  assert.equal(why({ url: 'https://www.reddit.com/r/ECEmemes', title: 'x' }, ['reddit.com/r/ECE']), 'reddit');
});
test('a workout to follow along with stays open, and shows about fitness do not', () => {
  for (const t of ['20 Min Full Body HIIT Workout | No Equipment', 'Yoga With Adriene - Home - Day 1', '10 Min Morning Stretch Routine', '15 MIN BEGINNER PILATES', 'How to Squat: Perfect Form for Beginners', 'The PERFECT Push Up | Do it right!', '7 Minute Workout', '5 Best Lower Back Pain Relief Exercises', 'Day 7 - 30 Day Yoga Challenge', '1 Mile Happy Walk | Walk at Home',
    '30 min Upper Body Strength - Follow Along']) assert.equal(why(video(t)), null, t);
  for (const t of ['I Did 100 Push-Ups a Day For 30 Days', 'I Tried Chris Hemsworth\'s Workout', 'Gym Motivation - Workout Music Mix 2026', 'My Insane Body Transformation', 'What I Eat in a Day to Stay Shredded', '1000 Squats Challenge', 'CBUM Leg Day Vlog | 4 Weeks Out', 'Reacting to TikTok Workouts', 'Epic Gym Fails Compilation', 'Ranking Every Exercise Tier List',
    'We Survived The Navy SEAL Workout', 'The Final Stretch']) assert.equal(why(video(t)), 'video', t);
  assert.equal(why(video('Pull Up Tutorial for Beginners', { category: 'Gaming' })), 'video');
  assert.equal(at('https://www.youtube.com/results?search_query=20+minute+yoga', '20 minute yoga - YouTube'), null);
});
test('lengths and the time that is left', () => {
  assert.deepEqual(['14', ' 3 ', 365, 0, 366, '1.5', '', 'two', null, -2].map(readDays), [14, 3, 365, null, null, null, null, null, null, null]);
  const min = 60000; const day = 24 * 60 * min;
  assert.deepEqual([14 * day, 14 * day - 5 * min, day + min, day, 90 * min, 30 * min, 1000].map((ms) => timeLeft(ms, 0)), ['14 days', '14 days', '2 days', '24 hours', '2 hours', '30 minutes', '1 minute']);
});

test('ending early takes a day, and can be taken back', (t) => {
  const hour = 3600e3; const ended = [];
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2027, 0, 4, 9).getTime() });
  const store = { data: {} };
  const it = new Challenge({ store, changed: () => {}, over: (run, early) => ended.push([run.days, early]) });
  const { startChallenge: start, endChallenge: end, keepChallenge: keep } = it.commands;
  const pass = (hours) => { t.mock.timers.tick(hours * hour); it.tick(); };

  start({ days: 14 }); end();
  pass(23); assert.ok(it.on);
  end(); pass(0.5); assert.ok(it.on, 'asking again changes nothing');
  keep(); pass(24); assert.ok(it.on, 'taken back');
  end(); pass(23.5); assert.ok(it.on, 'a whole new wait');
  pass(0.5); assert.ok(!it.on); assert.deepEqual(ended, [[14, true]]);
  assert.equal(store.data.challenge.run, null); assert.equal(store.data.challenge.past.length, 1);

  // In the last day there is nothing to wait for, and the end is a real one
  start({ days: 1 }); end(); assert.equal(store.data.challenge.run.quits, undefined);
  pass(24); assert.deepEqual(ended[1], [1, false]);
  // Kept across a restart, also one that lasts longer than the wait
  start({ days: 14 }); end();
  const next = new Challenge({ store: { data: JSON.parse(JSON.stringify(store.data)) }, changed: () => {}, over: (run, early) => ended.push([run.days, early]) });
  t.mock.timers.tick(30 * hour); assert.ok(!next.on); next.tick(); assert.deepEqual(ended[2], [14, true]);
});
