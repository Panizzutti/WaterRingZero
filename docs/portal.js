const params = new URLSearchParams(location.search)
if (params.has('broadcast')) {
  document.documentElement.classList.add('broadcast')
  document.title = 'WaterRingZero Arena'
} else {
  import('./game.js?v=12')
  import('./about.js?v=13')
  import('./camera.js?v=9')
}

const observer = new IntersectionObserver(([entry]) => {
  if (!entry.isIntersecting) return
  observer.disconnect()
  import('./arena.js?v=13.1')
})
observer.observe(document.querySelector('#arena'))
