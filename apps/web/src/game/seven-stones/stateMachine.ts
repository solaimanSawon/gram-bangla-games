import { SEVEN_STONES_CONFIG } from './constants';
import { toBanglaDigits } from './formatBn';
import type { GameHudSnapshot, GamePhase, LossReason } from './types';

/**
 * Pure game state machine for Seven Stones (সাতচাড়া).
 * Enforces legal transitions: AIMING -> REBUILDING -> WON / LOST.
 */
export class SevenStonesStateMachine {
  private phase: GamePhase = 'AIMING';
  private timeLeftSeconds: number = SEVEN_STONES_CONFIG.ROUND_DURATION_SECONDS;
  private stonesRebuilt = 0;
  private lives: number = SEVEN_STONES_CONFIG.MAX_LIVES;
  private throwsLeft: number = SEVEN_STONES_CONFIG.MAX_THROWS;
  private carryingStone = false;
  private ballInFlight = false;
  private aimPowerPercent = 0;
  private lossReason: LossReason = null;
  private transientMessageBn: string | null = null;

  public reset(): void {
    this.phase = 'AIMING';
    this.timeLeftSeconds = SEVEN_STONES_CONFIG.ROUND_DURATION_SECONDS;
    this.stonesRebuilt = 0;
    this.lives = SEVEN_STONES_CONFIG.MAX_LIVES;
    this.throwsLeft = SEVEN_STONES_CONFIG.MAX_THROWS;
    this.carryingStone = false;
    this.ballInFlight = false;
    this.aimPowerPercent = 0;
    this.lossReason = null;
    this.transientMessageBn = null;
  }

  public getPhase(): GamePhase {
    return this.phase;
  }

  public isTerminal(): boolean {
    return this.phase === 'WON' || this.phase === 'LOST';
  }

  public setAimPower(percent: number): void {
    if (this.phase !== 'AIMING') {
      this.aimPowerPercent = 0;
      return;
    }
    this.aimPowerPercent = Math.max(0, Math.min(100, Math.round(percent)));
  }

  public startThrow(): boolean {
    if (this.phase !== 'AIMING' || this.ballInFlight || this.throwsLeft <= 0) {
      return false;
    }
    this.ballInFlight = true;
    this.aimPowerPercent = 0;
    this.transientMessageBn = null;
    return true;
  }

  public registerStackHit(): boolean {
    if (this.phase !== 'AIMING') {
      return false;
    }
    this.ballInFlight = false;
    this.aimPowerPercent = 0;
    this.phase = 'REBUILDING';
    this.transientMessageBn = 'দারুণ! স্তূপ ভেঙেছে — এখন চাড়া কুড়িয়ে মাঝের বৃত্তে সাজান!';
    return true;
  }

  public registerMissedThrow(): void {
    if (this.phase !== 'AIMING' || !this.ballInFlight) {
      return;
    }
    this.ballInFlight = false;
    this.throwsLeft = Math.max(0, this.throwsLeft - 1);

    if (this.throwsLeft === 0) {
      this.phase = 'LOST';
      this.lossReason = 'OUT_OF_THROWS';
      this.transientMessageBn = null;
      return;
    }

    this.transientMessageBn = `লক্ষ্যভ্রষ্ট হয়েছে! আবার নিশানা করে বল ছুড়ুন (চেষ্টা বাকি: ${toBanglaDigits(this.throwsLeft)})`;
  }

  public pickUpStone(): boolean {
    if (this.phase !== 'REBUILDING' || this.carryingStone) {
      return false;
    }
    this.carryingStone = true;
    this.transientMessageBn = null;
    return true;
  }

  public placeCarriedStone(): boolean {
    if (this.phase !== 'REBUILDING' || !this.carryingStone) {
      return false;
    }
    this.carryingStone = false;
    this.stonesRebuilt = Math.min(SEVEN_STONES_CONFIG.TOTAL_STONES, this.stonesRebuilt + 1);

    if (this.stonesRebuilt >= SEVEN_STONES_CONFIG.TOTAL_STONES) {
      this.phase = 'WON';
      this.transientMessageBn = null;
    } else {
      this.transientMessageBn = `চমৎকার! ${toBanglaDigits(this.stonesRebuilt)}/${toBanglaDigits(SEVEN_STONES_CONFIG.TOTAL_STONES)} চাড়া সাজানো হয়েছে।`;
    }
    return true;
  }

  public registerPlayerHit(): boolean {
    if (this.phase !== 'REBUILDING') {
      return false;
    }
    this.lives = Math.max(0, this.lives - 1);

    if (this.lives === 0) {
      this.phase = 'LOST';
      this.lossReason = 'NO_LIVES';
      this.transientMessageBn = null;
      return true;
    }

    this.transientMessageBn = `বলের আঘাত লেগেছে! জীবন বাকি: ${toBanglaDigits(this.lives)}`;
    return true;
  }

  public tickTimer(deltaSeconds: number): boolean {
    if (this.isTerminal() || deltaSeconds <= 0) {
      return false;
    }

    const previousCeil = Math.ceil(this.timeLeftSeconds);
    this.timeLeftSeconds = Math.max(0, this.timeLeftSeconds - deltaSeconds);
    const nextCeil = Math.ceil(this.timeLeftSeconds);

    if (this.timeLeftSeconds <= 0) {
      this.phase = 'LOST';
      this.lossReason = 'TIME_UP';
      this.transientMessageBn = null;
      return true;
    }

    return nextCeil !== previousCeil;
  }

  public getSnapshot(): GameHudSnapshot {
    const timeUsedSeconds = Math.min(
      SEVEN_STONES_CONFIG.ROUND_DURATION_SECONDS,
      Math.max(0, Math.round(SEVEN_STONES_CONFIG.ROUND_DURATION_SECONDS - this.timeLeftSeconds)),
    );

    return {
      phase: this.phase,
      timeLeftSeconds: this.timeLeftSeconds,
      timeUsedSeconds,
      stonesRebuilt: this.stonesRebuilt,
      totalStones: SEVEN_STONES_CONFIG.TOTAL_STONES,
      lives: this.lives,
      maxLives: SEVEN_STONES_CONFIG.MAX_LIVES,
      throwsLeft: this.throwsLeft,
      maxThrows: SEVEN_STONES_CONFIG.MAX_THROWS,
      carryingStone: this.carryingStone,
      ballInFlight: this.ballInFlight,
      aimPowerPercent: this.aimPowerPercent,
      lossReason: this.lossReason,
      statusMessageBn: this.computeInstructionBn(),
    };
  }

  private computeInstructionBn(): string {
    if (this.phase === 'WON') {
      return 'অভিনন্দন! সবগুলো সাতচাড়া সাজিয়ে আপনি জিতে গেছেন!';
    }

    if (this.phase === 'LOST') {
      if (this.lossReason === 'NO_LIVES') {
        return 'ডিফেন্ডারের বলে আপনার ৩টি জীবনই শেষ হয়ে গেছে।';
      }
      if (this.lossReason === 'OUT_OF_THROWS') {
        return '৩টি চেষ্টাতেই স্তূপ ভাঙা যায়নি। আবার চেষ্টা করুন!';
      }
      return '১২০ সেকেন্ড সময় শেষ হয়ে গেছে। আবার চেষ্টা করুন!';
    }

    if (this.phase === 'AIMING') {
      if (this.ballInFlight) {
        return 'বল ছুটছে... স্তূপে লাগার অপেক্ষা!';
      }
      if (this.aimPowerPercent > 0) {
        return `নিশানা শক্তি ${toBanglaDigits(this.aimPowerPercent)}% — ছেড়ে দিলেই বল ছুড়বে!`;
      }
      if (this.transientMessageBn) {
        return this.transientMessageBn;
      }
      return `টেনে ধরে (ড্র্যাগ) নিশানা ঠিক করুন ও ছেড়ে বল ছুড়ুন (চেষ্টা বাকি: ${toBanglaDigits(this.throwsLeft)})`;
    }

    // REBUILDING phase
    if (this.carryingStone) {
      return 'হাতে একটি চাড়া আছে! মাঝের সবুজ বৃত্তে গিয়ে বসিয়ে দিন।';
    }
    if (this.transientMessageBn) {
      return this.transientMessageBn;
    }
    return 'মাঠে ছড়িয়ে থাকা চাড়া কুড়িয়ে আনুন এবং বটের বল এড়িয়ে চলুন!';
  }
}
