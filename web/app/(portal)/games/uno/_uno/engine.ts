// Keep the Next practice table on the same rules as the native room and offline build.
export {
  COLORS, COLOR_LABELS, COLOR_NAMES, KIND_LABELS,
  cardImage, describeCard, createDeck, topCard, createGame, scoreHand,
  hasCurrentColorCard, canPlay, legalMoves, canChallenge, challengeCost, challengeCard,
  callUno, playCard, chooseColor, drawCard, passTurn, nextRound, rankingOf, statusText,
  type UnoColor, type UnoKind, type WinCondition, type UnoPhase, type UnoCard, type UnoPlayer,
  type PendingChallenge, type UnoState, type CreateGameOptions, type RankingSource,
} from '@njuredcross/shared/uno';
