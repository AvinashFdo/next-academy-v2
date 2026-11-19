import type { Metadata } from 'next';
import { BookOpen, Users, Award, TrendingUp } from 'lucide-react';

export const metadata: Metadata = {
  title: 'About us',
  description: 'Learn about Altitude Learning Lab and our mission to make expert education accessible to everyone.',
};

const PILLARS = [
  {
    icon: BookOpen,
    title: 'Expert-led content',
    description: 'Every course is created and reviewed by professionals with real-world experience in their field.',
  },
  {
    icon: Users,
    title: 'Community of learners',
    description: 'Join thousands of learners advancing their skills and careers through structured, practical education.',
  },
  {
    icon: TrendingUp,
    title: 'Real-world outcomes',
    description: 'Our curriculum is built around practical skills that translate directly into career growth and opportunities.',
  },
  {
    icon: Award,
    title: 'Recognised certificates',
    description: 'Complete courses and earn certificates that demonstrate your commitment to continuous learning.',
  },
];

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-[#F8FAFC]">

      {/* Hero */}
      <div className="bg-[#0D0F1F]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center">
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white mb-5">
            Education that moves careers forward
          </h1>
          <p className="text-lg text-slate-400 leading-relaxed">
            Altitude Learning Lab was built on a simple belief: high-quality, expert-led education
            should be accessible to everyone, everywhere.
          </p>
        </div>
      </div>

      {/* Mission */}
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16">
        <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-8 mb-10">
          <h2 className="text-xl font-bold tracking-tight text-[#0D0F1F] mb-4">Our mission</h2>
          <p className="text-base text-[#475569] leading-relaxed mb-4">
            We partner with subject-matter experts to create courses that go beyond theory.
            Whether you&apos;re upskilling in your current role, switching careers, or learning
            something entirely new, Altitude Learning Lab gives you the structure and support to get there.
          </p>
          <p className="text-base text-[#475569] leading-relaxed">
            We believe learning should be flexible, engaging, and directly applicable to the
            challenges you face at work. Every course on our platform is designed with that
            principle at its core.
          </p>
        </div>

        {/* Pillars */}
        <div className="grid sm:grid-cols-2 gap-4">
          {PILLARS.map(({ icon: Icon, title, description }) => (
            <div key={title} className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-6">
              <div className="h-10 w-10 rounded-xl bg-[#EFF6FF] flex items-center justify-center mb-4">
                <Icon className="h-5 w-5 text-[#2563EB]" />
              </div>
              <h3 className="text-base font-semibold text-[#0D0F1F] mb-2">{title}</h3>
              <p className="text-sm text-[#475569] leading-relaxed">{description}</p>
            </div>
          ))}
        </div>
      </div>

    </div>
  );
}
