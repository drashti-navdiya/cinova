import { FileText } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function TermsOfServicePage() {
  return (
    <div className="min-h-full bg-[#070B14] px-4 py-10 text-white sm:px-6">
      <article className="mx-auto max-w-3xl rounded-2xl border border-[#263449] bg-[#101827] p-6 sm:p-10">
        <div className="mb-6 border-b border-[#1B263B] pb-6">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#263449] bg-[#050B18] px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-[#00D4FF]">
            <FileText className="h-3.5 w-3.5" />
            Legal
          </div>
          <h1 className="font-display text-3xl font-bold text-white">Terms of Service</h1>
          <p className="mt-2 text-xs text-[#8896AB]">Last updated: December 20, 2026</p>
        </div>

        <div className="space-y-6 text-sm leading-relaxed text-[#B0BAC9]">
          <section>
            <h2 className="font-display mb-2 text-lg font-bold text-white">1. Using CINOVA</h2>
            <p>
              CINOVA provides private and public watch rooms for synchronized viewing of embedded
              YouTube videos and, in Private Rooms only, user-uploaded video files. By creating an
              account, you agree to keep your login credentials secure and to follow these terms.
            </p>
          </section>

          <section>
            <h2 className="font-display mb-2 text-lg font-bold text-white">2. Content Responsibility</h2>
            <p>
              You are responsible for any videos you upload, links you share, and messages you send
              in chat. You must only upload media you own or have permission to share. Uploading
              pirated, unlawful, harmful, or abusive content is strictly prohibited.
            </p>
          </section>

          <section>
            <h2 className="font-display mb-2 text-lg font-bold text-white">3. Public &amp; Private Rooms</h2>
            <p>
              Hosts are responsible for managing participants in their rooms. Public Rooms are
              limited to synchronized YouTube links with host-controlled playback. File uploads are
              only permitted in Private Rooms. Room hosts may remove participants or close/delete
              rooms at their discretion.
            </p>
          </section>

          <section>
            <h2 className="font-display mb-2 text-lg font-bold text-white">4. Third-Party Services</h2>
            <p>
              Embedded YouTube playback is subject to YouTube’s own terms, embedding permissions,
              regional availability, and advertising. External streaming services (such as Prime
              Video, JioHotstar, Disney+, Sony LIV, or ZEE5) cannot be embedded or synchronized
              inside CINOVA and open on their official websites.
            </p>
          </section>

          <section>
            <h2 className="font-display mb-2 text-lg font-bold text-white">5. Service Availability</h2>
            <p>
              CINOVA is provided “as is” without guarantees of uninterrupted uptime, permanent file
              storage, or flawless synchronization across every network condition. Uploaded files
              are automatically removed after the room retention period ends.
            </p>
          </section>
        </div>

        <div className="mt-8 border-t border-[#1B263B] pt-5 text-xs text-[#8896AB]">
          See also:{' '}
          <Link to="/privacy" className="font-semibold text-[#00B7FF] hover:underline">
            Privacy Policy
          </Link>{' '}
          ·{' '}
          <Link to="/dmca" className="font-semibold text-[#00B7FF] hover:underline">
            Copyright / DMCA Policy
          </Link>
        </div>
      </article>
    </div>
  );
}
