import { useNavigate } from 'react-router'
import { PageHeader } from '@/components/dashboard'
import { useAuth } from '@/features/auth/authContext'
import { useMyInvites, useMyTeamRoom, type GameKind } from '@/features/board/teamApi'
import { loadBoard } from '@/lib/boardSave'
import { loadCards } from '@/lib/cardsSave'
import { GameArt, GamePicker, type GameSlide } from './GamePicker'
import { boardStatus, cardsStatus, GAME_PATH, readLastGame, saveLastGame, type GameId, type GameStatus } from './games'

/** "Paused · square 12…" for a game she can pick up again, else "New game · what it is". */
function statusOf(status: GameStatus, blurb: string): Pick<GameSlide, 'status' | 'statusLabel'> {
  return status.paused
    ? { status: <><span className="font-bold text-[#9A5B00]">Paused</span> · {status.line}</>, statusLabel: `Paused: ${status.line}` }
    : { status: <><span className="font-bold text-foreground">New game</span> · {blurb}</>, statusLabel: 'New game' }
}

// /games → every game in one place (PROJECT_PLAN.md §16): swipe to pick Board Review or Last Card,
// then tap its card to open it (its start screen has Continue, New game and, for Board Review, the team games).
export default function GamesPage() {
  const { session } = useAuth()
  const userId = session?.user.id ?? ''
  const navigate = useNavigate()

  // Where she left off in each game (saved on this device).
  const board = userId ? (loadBoard(userId)?.game ?? null) : null
  const cards = userId ? (loadCards(userId)?.game ?? null) : null
  // A team game invite or her turn is waiting (the same check as the red dot on the Games nav icon).
  const invites = useMyInvites()
  const room = useMyTeamRoom()
  // An invite or her turn waiting, for each game (the rooms say which game: migration 0043)
  const waitingFor = (game: GameKind) =>
    (invites.data ?? []).some((inv) => inv.game === game) || (room.data?.myTurn === true && room.data.game === game)

  const games: GameSlide[] = [
    {
      id: 'board',
      title: 'Board Review',
      ...statusOf(boardStatus(board), 'Snakes and ladders through the six subjects. Answer right to move.'),
      alert: waitingFor('board') ? 'Team game waiting' : null,
      art: <GameArt art={{ kind: 'board', layoutId: board?.layoutId ?? 0, token: board && !board.finished ? board.position : 1 }} />,
    },
    {
      id: 'cards',
      title: 'Last Card',
      ...statusOf(cardsStatus(cards), 'Match the subject or the number. Answer right to put a card down.'),
      alert: waitingFor('cards') ? 'Team game waiting' : null,
      art: <GameArt art={{ kind: 'cards' }} />,
    },
  ]

  return (
    // Tablets and computers: one screen tall, no scrolling (like the game start screens), the cards in the middle.
    // Phones: a game card is taller than what's left of the screen, so the page simply scrolls.
    <div className="mx-auto flex max-w-5xl flex-col gap-4 md:h-[calc(100dvh-2.5rem)] md:min-h-150">
      <PageHeader title="Games" subtitle="Learn while you play. Every answer counts in your scores." />
      <GamePicker
        games={games}
        initial={readLastGame()}
        onShow={(id) => saveLastGame(id as GameId)}
        onOpen={(id) => {
          saveLastGame(id as GameId)
          navigate(GAME_PATH[id as GameId])
        }}
      />
    </div>
  )
}
