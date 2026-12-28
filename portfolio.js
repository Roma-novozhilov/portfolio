const header = document.querySelector('#header');
const menu = document.querySelector('#menu');
const menuButton = document.querySelector('.menu-toggle');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const stacked = matchMedia('(max-width: 740px), (max-aspect-ratio: 5/6) and (max-width: 1024px)');

function setMenu(open) {
  header.classList.toggle('expanded', open);
  menuButton.setAttribute('aria-expanded', String(open));
}

menuButton.addEventListener('click', event => {
  const show = !header.classList.contains('expanded');
  setMenu(show);
  if (show && event.detail === 0) menu.querySelector('a').focus();
});
document.addEventListener('click', event => {
  if (!menuButton.contains(event.target)) setMenu(false);
});
document.addEventListener('focusin', event => {
  if (!header.contains(event.target)) setMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && header.classList.contains('expanded')) {
    setMenu(false);
    menuButton.focus();
  }
});
matchMedia('(max-width:900px)').addEventListener('change', () => setMenu(false));

const sections = Array.from(menu.querySelectorAll('a'), link => ({
  link,
  section: document.querySelector(link.hash)
}));
const intro = document.querySelector('.intro');
const endArt = document.querySelector('.end-art');
const hero = document.querySelector('#hero');

function updateScroll() {
  header.classList.toggle('scrolled', scrollY > 28);
  const bottom = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
  const active = bottom ? sections.at(-1) : sections.findLast(item => item.section.getBoundingClientRect().top < innerHeight * .32);
  for (const item of sections) {
    if (item === active) item.link.setAttribute('aria-current', 'location');
    else item.link.removeAttribute('aria-current');
  }
  if (reducedMotion.matches || stacked.matches) {
    intro.style.translate = '';
    endArt.style.transform = '';
    return;
  }
  if (scrollY < hero.offsetHeight * 1.2) intro.style.translate = '0 ' + scrollY * .12 + 'px';
  const footerOffset = endArt.parentElement.getBoundingClientRect().top;
  if (footerOffset < innerHeight*1.6) {
    endArt.style.transform = 'translateY(' + footerOffset * -.15 + 'px) rotate(' + footerOffset * .04 + 'deg)';
  }
}

addEventListener('scroll', updateScroll, {passive: true});
addEventListener('resize', updateScroll);
reducedMotion.addEventListener('change', updateScroll);
updateScroll();

const reveal = new IntersectionObserver(entries => {
  for (const {target, isIntersecting} of entries) {
    if (!isIntersecting) continue;
    reveal.unobserve(target);
    target.classList.add('visible');
    if (reducedMotion.matches) continue;
    const group = target.matches('li,.work');
    const index = group ? Array.from(target.parentElement.children).indexOf(target) : 0;
    target.animate([
      {opacity: 0, transform: 'translateY(38px)'},
      {opacity: 1, transform: 'translateY(0)'}
    ], {duration: 770, delay: index * 80, easing: 'cubic-bezier(.2,.8,.2,1)', fill:'backwards'});
  }
}, {rootMargin: '0px 0px -3% 0px'});
document.querySelectorAll('[data-rise]').forEach(el => reveal.observe(el));

// Animate between the actual content heights, including on narrow screens
// where the project previews sit inside the expanded panel.
const openAnimations = new Map();
const cases = document.querySelectorAll('.case');
function togglePanel(panel, open) {
  const summary = panel.querySelector('summary');
  const start = panel.getBoundingClientRect().height;
  openAnimations.get(panel)?.cancel();
  panel.open = true;
  panel.classList.toggle('closing', !open);
  const end = open ? panel.getBoundingClientRect().height : summary.offsetHeight + (panel.matches(':last-child') ? 2 : 1);
  const motion = panel.animate({height: [start+'px', end+'px']}, {
    duration: reducedMotion.matches ? 0 : 460,
    easing: 'cubic-bezier(.22,.8,.2,1)'
  });
  openAnimations.set(panel, motion);
  motion.onfinish = () => {
    panel.open = open;
    panel.classList.remove('closing');
    openAnimations.delete(panel);
    if (open && stacked.matches) {
      const bounds = panel.getBoundingClientRect();
      if (bounds.top < header.offsetHeight || bounds.bottom > innerHeight) {
        summary.scrollIntoView({block:'start'});
      }
    }
  };
}

document.querySelectorAll('summary').forEach(summary => {
  summary.addEventListener('click', event => {
    event.preventDefault();
    const panel = summary.parentElement;
    const expand = !panel.open || panel.classList.contains('closing');
    if (panel.matches('.case') && expand) {
      for (const other of cases) {
        if (other !== panel && other.open && !other.classList.contains('closing')) togglePanel(other,false);
      }
    }
    togglePanel(panel,expand);
  });
});

for (const preview of document.querySelectorAll('.preview,.example')) {
  preview.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || reducedMotion.matches) return;
    const bounds = preview.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width - .5;
    const y = (event.clientY - bounds.top) / bounds.height - .5;
    preview.firstElementChild.style.translate = x * 16 + 'px ' + y * 16 + 'px';
  });
  preview.addEventListener('pointerleave', () => preview.firstElementChild.style.translate = '');
}
