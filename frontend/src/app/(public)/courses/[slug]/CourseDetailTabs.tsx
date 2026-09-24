'use client';

import { useState } from 'react';
import { CheckCircle, ChevronDown, ChevronUp } from 'lucide-react';
import type { Course } from '@/types';

interface Tab {
  id: string;
  label: string;
  hasContent: boolean;
}

export default function CourseDetailTabs({
  course,
}: {
  course: Course;
}) {
  const [activeTab, setActiveTab] = useState('overview');
  const [expandedFaq, setExpandedFaq] = useState<number | null>(null);
  const [expandedLesson, setExpandedLesson] = useState<number | null>(null);

  const tabs: Tab[] = [
    {
      id: 'highlights',
      label: 'Course Highlights',
      hasContent: course.highlights.length > 0,
    },
    {
      id: 'overview',
      label: 'Overview',
      hasContent: true, // always show
    },
    {
      id: 'whoIsItFor',
      label: 'Who Is It For',
      hasContent: course.whoIsItFor.length > 0,
    },
    {
      id: 'entryRequirements',
      label: 'Entry Requirements',
      hasContent: course.entryRequirements.length > 0,
    },
    {
      id: 'curriculum',
      label: 'Curriculum',
      hasContent: (course.lessons?.length || 0) > 0,
    },
    {
      id: 'faq',
      label: 'FAQ',
      hasContent: course.faqs.length > 0,
    },
  ].filter((tab) => tab.hasContent);

  return (
    <>
      {/* Sticky tab bar — blends with hero bottom. top-16 matches the
          fixed Navbar's h-16 so it tucks in flush below it rather than
          under it. */}
      <div className="sticky top-16 z-30 bg-[#0D0F1F]">
        <div className="max-w-7xl mx-auto px-6">
          <div className="flex overflow-x-auto scrollbar-hide">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-5 py-4 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
                  activeTab === tab.id
                    ? 'border-[#2563EB] text-white'
                    : 'border-transparent text-slate-400 hover:text-white hover:border-slate-600'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* White content area starts here */}
      <div className="bg-white">
      <div className="max-w-7xl mx-auto px-6 py-10">
        <div className="max-w-3xl">

          {/* HIGHLIGHTS TAB */}
          {activeTab === 'highlights' && (
            <div>
              <h2 className="text-2xl font-bold text-[#0D0F1F] mb-6">Course Highlights</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {course.highlights.map((highlight, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-3 p-4 rounded-xl border border-[#E2E8F0] bg-white"
                  >
                    <div className="h-6 w-6 rounded-full bg-blue-50 flex items-center justify-center shrink-0 mt-0.5">
                      <CheckCircle className="h-3.5 w-3.5 text-[#2563EB]" />
                    </div>
                    <span className="text-sm text-[#0D0F1F] leading-relaxed">{highlight}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* OVERVIEW TAB */}
          {activeTab === 'overview' && (
            <div className="space-y-8">
              {/* Description */}
              <div>
                <h2 className="text-2xl font-bold text-[#0D0F1F] mb-4">About this course</h2>
                <div className="prose prose-slate max-w-none">
                  {course.description.split('\n').map((para, i) => (
                    para.trim() && (
                      <p key={i} className="text-slate-600 leading-relaxed mb-3">
                        {para}
                      </p>
                    )
                  ))}
                </div>
              </div>

              {/* Learning outcomes */}
              {course.learningOutcomes.length > 0 && (
                <div>
                  <h3 className="text-xl font-bold text-[#0D0F1F] mb-4">What you will learn</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {course.learningOutcomes.map((outcome, i) => (
                      <div key={i} className="flex items-start gap-3">
                        <CheckCircle className="h-5 w-5 text-green-500 shrink-0 mt-0.5" />
                        <span className="text-sm text-slate-600 leading-relaxed">{outcome}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* WHO IS IT FOR TAB */}
          {activeTab === 'whoIsItFor' && (
            <div>
              <h2 className="text-2xl font-bold text-[#0D0F1F] mb-6">Who Is This Course For</h2>
              <div className="space-y-3">
                {course.whoIsItFor.map((item, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-3 p-4 rounded-xl bg-blue-50 border border-blue-100"
                  >
                    <div className="h-6 w-6 rounded-full bg-[#2563EB] flex items-center justify-center shrink-0 mt-0.5 text-white text-xs font-bold">
                      {i + 1}
                    </div>
                    <span className="text-sm text-[#0D0F1F] leading-relaxed">{item}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ENTRY REQUIREMENTS TAB */}
          {activeTab === 'entryRequirements' && (
            <div>
              <h2 className="text-2xl font-bold text-[#0D0F1F] mb-6">Entry Requirements</h2>
              <div className="space-y-3">
                {course.entryRequirements.map((req, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-3 p-4 rounded-xl border border-[#E2E8F0] bg-white"
                  >
                    <CheckCircle className="h-5 w-5 text-green-500 shrink-0 mt-0.5" />
                    <span className="text-sm text-slate-600 leading-relaxed">{req}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* CURRICULUM TAB */}
          {activeTab === 'curriculum' && (
            <div>
              <h2 className="text-2xl font-bold text-[#0D0F1F] mb-2">Course Curriculum</h2>
              <p className="text-slate-400 text-sm mb-6">
                {course.lessons?.length} lessons
              </p>
              <div className="border border-[#E2E8F0] rounded-2xl overflow-hidden">
                {course.lessons?.map((lesson, i) => (
                  <div key={lesson.id} className="border-b border-[#E2E8F0] last:border-b-0">
                    <button
                      onClick={() => setExpandedLesson(expandedLesson === i ? null : i)}
                      className="w-full flex items-center justify-between px-6 py-4 hover:bg-slate-50 transition-colors text-left"
                    >
                      <div className="flex items-center gap-4">
                        <span className="text-xs font-semibold text-slate-400 w-6 shrink-0">
                          {String(i + 1).padStart(2, '0')}
                        </span>
                        <span className="text-sm font-medium text-[#0D0F1F]">{lesson.title}</span>
                        {lesson.quiz && (
                          <span className="text-xs bg-green-50 text-green-700 border border-green-200 rounded-full px-2 py-0.5 font-medium">
                            Quiz
                          </span>
                        )}
                      </div>
                      {lesson.description ? (
                        expandedLesson === i
                          ? <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" />
                          : <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
                      ) : null}
                    </button>
                    {expandedLesson === i && lesson.description && (
                      <div className="px-6 pb-4 pl-16">
                        <p className="text-sm text-slate-500 leading-relaxed">
                          {lesson.description}
                        </p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* FAQ TAB */}
          {activeTab === 'faq' && (
            <div>
              <h2 className="text-2xl font-bold text-[#0D0F1F] mb-6">Frequently Asked Questions</h2>
              <div className="space-y-3">
                {course.faqs.map((faq, i) => (
                  <div key={i} className="border border-[#E2E8F0] rounded-xl overflow-hidden">
                    <button
                      onClick={() => setExpandedFaq(expandedFaq === i ? null : i)}
                      className="w-full flex items-center justify-between px-6 py-4 text-left hover:bg-slate-50 transition-colors"
                    >
                      <span className="text-sm font-semibold text-[#0D0F1F] pr-4">
                        {faq.question}
                      </span>
                      {expandedFaq === i
                        ? <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" />
                        : <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
                      }
                    </button>
                    {expandedFaq === i && (
                      <div className="px-6 pb-4 border-t border-[#E2E8F0] pt-4 bg-slate-50">
                        <p className="text-sm text-slate-600 leading-relaxed">
                          {faq.answer}
                        </p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>
      </div>
      </div>
    </>
  );
}
