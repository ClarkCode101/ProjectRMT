import { lazy, Suspense } from 'react'
import { createBrowserRouter, Navigate } from 'react-router'
import { AppLayout } from '@/components/AppLayout'
import { FullPageMessage } from '@/components/FullPageMessage'
import { RouteError } from '@/components/RouteError'
import { RequireAuth } from '@/features/auth/RequireAuth'

// Each page is its own download (lazy), so the first load stays small on mobile data.
const LoginPage = lazy(() => import('@/features/auth/LoginPage'))
const PrivacyPage = lazy(() => import('@/features/auth/PrivacyPage'))
const HomePage = lazy(() => import('@/features/home/HomePage'))
const PlanPage = lazy(() => import('@/features/plan/PlanPage'))
const PracticePage = lazy(() => import('@/features/quiz/PracticePage'))
const MockPage = lazy(() => import('@/features/mock/MockPage'))
const FlashcardsPage = lazy(() => import('@/features/flashcards/FlashcardsPage'))
const BoardPage = lazy(() => import('@/features/board/BoardPage'))
const TeamRoomPage = lazy(() => import('@/features/board/TeamRoomPage'))
const JoinTeamPage = lazy(() => import('@/features/board/JoinTeamPage'))
const CardsPage = lazy(() => import('@/features/cards/CardsPage'))
const GamesPage = lazy(() => import('@/features/games/GamesPage'))
const ReviewPage = lazy(() => import('@/features/review/ReviewPage'))
const ReferencePage = lazy(() => import('@/features/reference/ReferencePage'))
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'))
const QuestionsPage = lazy(() => import('@/features/questions/QuestionsPage'))
const QuestionEditorPage = lazy(() => import('@/features/questions/QuestionEditorPage'))
const QuestionUploadPage = lazy(() => import('@/features/questions/QuestionUploadPage'))
const CommunityPage = lazy(() => import('@/features/community/CommunityPage'))
const StudyRoomPage = lazy(() => import('@/features/study/StudyRoomPage'))
const ReaderPage = lazy(() => import('@/features/study/ReaderPage'))
const CardReviewPage = lazy(() => import('@/features/study/CardReviewPage'))

// errorElement: our own "ProjectRMT was updated / Reload" screen instead of the router's plain error page.
export const router = createBrowserRouter([
  {
    path: '/login',
    errorElement: <RouteError />,
    element: (
      <Suspense fallback={<FullPageMessage>Loading…</FullPageMessage>}>
        <LoginPage />
      </Suspense>
    ),
  },
  {
    // Public, no login: Google needs a privacy policy link for "Continue with Google".
    path: '/privacy',
    errorElement: <RouteError />,
    element: (
      <Suspense fallback={<FullPageMessage>Loading…</FullPageMessage>}>
        <PrivacyPage />
      </Suspense>
    ),
  },
  {
    // Everything inside here needs a logged-in user.
    errorElement: <RouteError />,
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/plan', element: <PlanPage /> },
      { path: '/practice', element: <PracticePage /> },
      { path: '/mock', element: <MockPage /> },
      { path: '/flashcards', element: <FlashcardsPage /> },
      { path: '/games', element: <GamesPage /> },
      { path: '/review', element: <ReviewPage /> },
      { path: '/board', element: <BoardPage /> },
      { path: '/board/team/:roomId', element: <TeamRoomPage /> },
      { path: '/board/join/:code', element: <JoinTeamPage /> },
      { path: '/cards', element: <CardsPage /> },
      // Last Card with classmates: the same room page as Board Review's team games (the room says which game)
      { path: '/cards/team/:roomId', element: <TeamRoomPage /> },
      { path: '/reference', element: <ReferencePage /> },
      { path: '/settings', element: <SettingsPage /> },
      // The old Review Again list; reviewing mistakes is now a quiz (answer first, then see why).
      { path: '/mistakes', element: <Navigate to="/practice?from=mistakes" replace /> },
      // The old Progress page; its scores now live on Practice (the rack + topic popup).
      { path: '/dashboard', element: <Navigate to="/practice" replace /> },
      { path: '/questions', element: <QuestionsPage /> },
      { path: '/questions/new', element: <QuestionEditorPage /> },
      { path: '/questions/upload', element: <QuestionUploadPage /> },
      { path: '/questions/:id/edit', element: <QuestionEditorPage /> },
      { path: '/community', element: <CommunityPage /> },
      // Study Room (migration 0048): her own PDFs, and the reader
      { path: '/study', element: <StudyRoomPage /> },
      { path: '/study/read/:fileId', element: <ReaderPage /> },
      // Cards she made from her PDFs (migration 0049); ?file=ID for one PDF
      { path: '/study/cards', element: <CardReviewPage /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
])
