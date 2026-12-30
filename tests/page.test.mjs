/* Titles, authors and sign-in pages. The posts are made up. Run: npm test */
import assert from 'node:assert/strict'
import { authorOf, isMoved, isSignIn, titleOf, withoutCount } from '../src/utils/page.js'

const check = (name, work) => { try { work(); console.log('ok   ' + name) } catch (e) { process.exitCode = 1; console.log('FAIL ' + name + '\n     ' + e.message) } }
const post = 'https://www.facebook.com/somchai/posts/abc'

check('the number of messages goes, a number that is the title stays', () => {
  assert.equal(withoutCount('(13) Somchai | Facebook', post), 'Somchai | Facebook')
  assert.equal(withoutCount('(20+) Video', 'https://m.youtube.com/watch?v=1'), 'Video')
  assert.equal(withoutCount('(500) Days of Summer', 'https://films.example/500'), '(500) Days of Summer')
  assert.equal(withoutCount('(13)', post), '(13)')
  assert.equal(withoutCount('(3) x', 'https://netflix.com/'), '(3) x')
  assert.equal(withoutCount(undefined, 'no address'), '')
})

check('a Facebook post has its author in the title, a profile and other websites do not', () => {
  const meta = { title: 'Somchai T.', description: 'Hello' }
  assert.equal(authorOf(meta, post), 'Somchai T.')
  assert.equal(authorOf(meta, 'https://www.facebook.com/somchai'), '')
  assert.equal(authorOf(meta, 'https://blog.example/posts/1'), '')
  assert.equal(authorOf(meta, 'https://notfacebook.com/posts/1'), '')
  assert.equal(authorOf({ ...meta, author: 'Ann' }, 'https://blog.example/posts/1'), 'Ann')
})

check('a title that says nothing becomes the author and the first words', () => {
  const site = { name: 'Facebook', author: 'Somchai T.', description: 'We planted trees.\nThank you all' }
  for (const title of ['Facebook', '(2) Facebook', 'Somchai T.', '', 'facebook.com', post]) assert.equal(titleOf(title, site, post), 'Somchai T.: "We planted trees. Thank you all"')
  assert.equal(titleOf('Planting trees', site, post), 'Planting trees')
  assert.equal(titleOf('Facebook', { name: 'Facebook' }, post), 'Facebook')
  assert.equal(titleOf('Facebook', undefined, post), 'Facebook')
})

check('long first words are not cut inside a word, in Thai neither', () => {
  const words = (description) => titleOf('', { author: 'A', description }, post).slice(4, -2)
  assert.equal(words('tree '.repeat(40)), 'tree '.repeat(14).trim())
  const thai = words('ขอบคุณทุกคนที่มาช่วยกันปลูกต้นไม้'.repeat(5))
  assert.ok(thai.length <= 70 && thai.length > 40)
  assert.ok(!/^\p{M}/u.test('ขอบคุณทุกคนที่มาช่วยกันปลูกต้นไม้'.repeat(5).slice(thai.length)))
  assert.equal(words('x'.repeat(300)).length, 70)
})

check('a page to sign in is not the page that was asked for', () => {
  assert.ok(isSignIn(post, 'https://www.facebook.com/login/?next=x'))
  assert.ok(isSignIn('https://mail.example/', 'https://accounts.example/v3/signin'))
  assert.ok(!isSignIn(post, post))
  assert.ok(isSignIn('https://a.example/x', 'https://a.example/users/sign_in'))
  assert.ok(isSignIn('https://www.youtube.com/watch?v=1', 'https://consent.youtube.com/m?x=1'))
  assert.ok(isMoved('https://a.example/old/post', 'https://www.a.example/'))
  assert.ok(!isMoved('https://a.example/index.html', 'https://a.example/'))
  assert.ok(!isMoved('https://short.example/x', 'https://a.example/'))
  assert.ok(!isMoved('https://a.example/x', 'https://a.example/#/x')) // some apps show every page there
  assert.ok(!isSignIn('https://a.example/login', 'https://a.example/login/'))
  assert.ok(!isSignIn('https://a.example/x', 'https://a.example/blogin-tips'))
})
