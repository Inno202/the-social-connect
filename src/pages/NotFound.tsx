import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useTitle } from '../lib/useTitle';

/** Shown for any address the site does not have (and for an event that does not exist or was removed). */
export default function NotFound() {
  useTitle('Page not found');
  return (
    <div className="wrap py-8 md:py-14">
      <section className="band max-w-3xl mx-auto p-8 sm:p-12 md:p-16 text-center" aria-labelledby="nf-title">
        <p className="display text-lime leading-none text-[clamp(5rem,22vw,10rem)] num" aria-hidden>404</p>
        <h1 id="nf-title" className="t-title mt-4">This page is not <span className="text-lime">here</span></h1>
        <p className="mt-4 text-lg text-white/80 max-w-md mx-auto">The link may be old, or the page has moved. The events and your tickets are one tap away.</p>
        <div className="even-row mt-8 [--even-min:11rem] max-w-md mx-auto">
          <Link to="/events" className="btn btn-accent">See events <ArrowRight className="btn-arrow" aria-hidden /></Link>
          <Link to="/" className="btn btn-outline-light">Back to home</Link>
        </div>
        <nav aria-label="Other pages" className="mt-8 flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm">
          {[['/tickets', 'Ticket history'], ['/gallery', 'Gallery'], ['/news', 'News'], ['/contact', 'Contact']].map(([to, label]) => (
            <Link key={to} to={to} className="min-h-[44px] min-w-[44px] px-2 inline-flex items-center justify-center text-white/80 hover:text-lime underline-offset-4 hover:underline">{label}</Link>
          ))}
        </nav>
      </section>
    </div>
  );
}
