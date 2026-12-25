/*
 * Imaginary external hardware interface
 */

export interface HardwareInterface {
  /**
   * Put head to tape; start showing picture
   */
  engageHead(): void;
  /**
   * Remove head from tape; show black screen
   */
  disengageHead(): void;
  /**
   * Start the motor spinning
   */
  startMotor(direction: "forward" | "backward", speed: number): void;
  /**
   * Stop the motor spinning
   */
  stopMotor(): void;
  /**
   * The deck can sense the ends, but not how much tape is on either reel.
   */
  atStart(): boolean;
  atEnd(): boolean;
  /**
   * Report seconds of tape travelled since the last reading, negative for rewind.
   */
  onMove(callback: (seconds: number) => void): () => void;
  on(name: "end" | "start", callback: () => void): () => void;
}
