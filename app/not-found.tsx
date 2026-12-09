/*
 * Configure not found for the project.
 * Keep build or development tool behavior in one place.
 * Read by the matching framework or package script.
 */

import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-slate-950 text-slate-100 p-4">
      <h2 className="text-2xl font-bold mb-2">Page Not Found</h2>
      <p className="text-slate-400 mb-4">Could not find requested resource.</p>
      <Link href="/" className="px-4 py-2 bg-orange-600 hover:bg-orange-500 rounded-lg text-white font-medium">
        Return Home
      </Link>
    </div>
  );
}
