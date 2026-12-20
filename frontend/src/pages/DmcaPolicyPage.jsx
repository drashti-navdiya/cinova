import { Copyright } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function DmcaPolicyPage() {
  return (
    <div className="min-h-full bg-[#070B14] px-4 py-10 text-white sm:px-6">
      <article className="mx-auto max-w-3xl rounded-2xl border border-[#263449] bg-[#101827] p-6 sm:p-10">
        <div className="mb-6 border-b border-[#1B263B] pb-6">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#263449] bg-[#050B18] px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-[#00D4FF]">
            <Copyright className="h-3.5 w-3.5" />
            Legal
          </div>
          <h1 className="font-display text-3xl font-bold text-white">Copyright &amp; DMCA Policy</h1>
          <p className="mt-2 text-xs text-[#8896AB]">Last updated: December 20, 2026</p>
        </div>

        <div className="space-y-6 text-sm leading-relaxed text-[#B0BAC9]">
          <section>
            <h2 className="font-display mb-2 text-lg font-bold text-white">1. Respect for Copyright</h2>
            <p>
              CINOVA respects the intellectual property rights of creators, studios, and
              distributors. Users may only upload videos inside Private Rooms when they hold the
              legal right or permission to do so. Public Rooms only permit embedded YouTube links
              controlled by YouTube’s own copyright and embedding rules.
            </p>
          </section>

          <section>
            <h2 className="font-display mb-2 text-lg font-bold text-white">2. Submitting a Takedown Notice</h2>
            <p>
              If you believe content hosted on CINOVA infringes your copyright, please notify the
              site administrator with:
            </p>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>Identification of the copyrighted work you claim has been infringed.</li>
              <li>Sufficient detail to locate the material (room name/ID, video title, or date).</li>
              <li>Your contact information (name, email, and organization if applicable).</li>
              <li>
                A good-faith statement that the use is not authorized by the copyright owner, its
                agent, or the law.
              </li>
              <li>
                A statement that the information in your notice is accurate and that you are the
                owner or authorized to act on the owner’s behalf.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="font-display mb-2 text-lg font-bold text-white">3. Automatic File Expiry</h2>
            <p>
              CINOVA does not maintain a permanent public media library. Uploaded files exist only
              inside Private Rooms and expire automatically after the retention period (default: 7
              days after a room closes or expires).
            </p>
          </section>

          <section>
            <h2 className="font-display mb-2 text-lg font-bold text-white">4. Repeat Violations</h2>
            <p>
              Upon receiving a valid notice, administrators may remove the reported content, close
              the associated room, and deactivate accounts responsible for repeated copyright
              infringement.
            </p>
          </section>
        </div>

        <div className="mt-8 border-t border-[#1B263B] pt-5 text-xs text-[#8896AB]">
          See also:{' '}
          <Link to="/terms" className="font-semibold text-[#00B7FF] hover:underline">
            Terms of Service
          </Link>{' '}
          ·{' '}
          <Link to="/privacy" className="font-semibold text-[#00B7FF] hover:underline">
            Privacy Policy
          </Link>
        </div>
      </article>
    </div>
  );
}
