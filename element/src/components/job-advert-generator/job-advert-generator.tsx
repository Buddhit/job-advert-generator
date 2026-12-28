import { Component, Event, EventEmitter, Host, Prop, State, h } from '@stencil/core';
import { ADVERT_ENDPOINT } from '../../advert/advert-endpoint';
import { sanitiseAdvertHtml } from '../../advert/advert-html';
import { readAdvertInfo } from '../../advert/advert-info';
import { ADVERT_TEXT } from '../../advert/advert-text';
import { writeAdvert } from '../../advert/advert-writer';
import type { AdvertProblem, JobAdvertInfo, WriterStatus, WritingOutcome } from '../../advert/advert.type';

/** Problems that asking again would not fix. */
const LASTING_PROBLEMS: AdvertProblem[] = ['limit_reached', 'invalid_request', 'missing_account'];

/**
 * A button that writes a job advert from whatever the host page knows about the job, shows
 * it in a popup as it is written, and hands it back as HTML when the user presses Insert.
 *
 * @slot trigger - The page's own button or link, used in place of the built-in button. While
 * there is nothing to write from, the element has the class `job-advert-generator--disabled`
 * for the page to style it by, and clicks are ignored.
 */
@Component({
  tag: 'job-advert-generator',
  styleUrl: 'job-advert-generator.css',
  shadow: true,
})
export class JobAdvertGenerator {
  /**
   * What is known about the job: a sentence, or an object in any shape. The attribute takes
   * plain text or a JSON object as text.
   */
  @Prop() info?: JobAdvertInfo;

  /** The host's id for the customer the advert is for. Each account has its own daily limit. */
  @Prop() accountId?: string;

  /** For local development and tests only. Left out, the deployed endpoint is used. */
  @Prop() endpoint?: string;

  /** Fired when the user presses Insert. `detail.html` is the advert, safe to put in a page. */
  @Event() advertInserted!: EventEmitter<{ html: string }>;

  @State() private status: WriterStatus = 'idle';
  @State() private advertHtml = '';
  @State() private problem?: AdvertProblem;

  private dialog?: HTMLDialogElement;
  private writing?: AbortController;

  /**
   * @description Opens the popup and starts writing.
   * @returns void
   */
  private openAndWrite(): void {
    if (!this.canWrite()) return;

    this.dialog?.showModal();
    void this.startWriting();
  }

  /**
   * @description Writes the advert, showing it as it arrives. A run that was cancelled or
   * replaced by a newer one leaves the popup alone.
   * @param fresh True to write a new advert even when one is saved for this information.
   * @returns A promise that settles when writing has ended.
   */
  private async startWriting(fresh = false): Promise<void> {
    const reading = readAdvertInfo(this.info);
    if (!reading.ok) return;

    this.writing?.abort();
    const writing = new AbortController();
    this.writing = writing;
    this.status = 'writing';
    this.advertHtml = '';
    this.problem = undefined;

    const outcome = await this.outcomeOfWriting(reading.info, fresh, writing.signal);
    if (outcome === 'cancelled' || this.writing !== writing) return;

    if (outcome === 'done') {
      this.status = 'done';
      return;
    }
    this.status = 'problem';
    this.problem = outcome;
  }

  /**
   * @description Asks for the advert and shows it as it arrives. Anything unexpected, such as
   * a fault in the page around it, ends as `unavailable` so the popup never hangs.
   * @param info The job information to send.
   * @param fresh True to skip a saved advert.
   * @param signal Aborted when the popup closes.
   * @returns How writing ended.
   */
  private async outcomeOfWriting(info: JobAdvertInfo, fresh: boolean, signal: AbortSignal): Promise<WritingOutcome> {
    if (!this.accountId) return 'missing_account';

    try {
      return await writeAdvert({
        endpoint: this.endpoint || ADVERT_ENDPOINT,
        info,
        accountId: this.accountId,
        fresh,
        signal,
        onHtml: (html) => (this.advertHtml = sanitiseAdvertHtml(html)),
      });
    } catch {
      return 'unavailable';
    }
  }

  /**
   * @description Hands the advert to the host page and closes the popup.
   * @returns void
   */
  private insertAdvert(): void {
    this.advertInserted.emit({ html: sanitiseAdvertHtml(this.advertHtml) });
    this.dialog?.close();
  }

  /**
   * @description Runs whenever the popup closes, by button or Escape: stops any writing in
   * progress so no more is paid for.
   * @returns void
   */
  private stopWriting(): void {
    this.writing?.abort();
    this.writing = undefined;
    this.status = 'idle';
  }

  /**
   * @description Chooses the sentence screen readers hear as the state changes.
   * @returns The sentence, or an empty string when nothing is happening.
   */
  private announcement(): string {
    if (this.status === 'writing') return ADVERT_TEXT.writing;
    if (this.status === 'done') return ADVERT_TEXT.finished;
    if (this.status === 'problem' && this.problem) return ADVERT_TEXT.problems[this.problem];

    return '';
  }

  /**
   * @description Says whether there is job information and somewhere to send it.
   * @returns True when the advert can be written.
   */
  private canWrite(): boolean {
    return readAdvertInfo(this.info).ok && Boolean(this.endpoint || ADVERT_ENDPOINT);
  }

  render() {
    const canWrite = this.canWrite();

    return (
      <Host class={{ 'job-advert-generator--disabled': !canWrite }}>
      <div class="generator">
        <span class="generator__trigger" onClick={() => this.openAndWrite()}>
          <slot name="trigger">
            <button
              type="button"
              class="generator__button generator__button--primary"
              data-testid="job-advert-generator-open-button"
              disabled={!canWrite}
            >
              {ADVERT_TEXT.open}
            </button>
          </slot>
        </span>

        <dialog
          class="generator__dialog"
          aria-labelledby="generator-heading"
          ref={(element) => (this.dialog = element)}
          onClose={() => this.stopWriting()}
        >
          <h2 id="generator-heading" class="generator__heading">
            {ADVERT_TEXT.heading}
          </h2>

          <p
            class={{ 'generator__status': true, 'generator__status--problem': this.status === 'problem' }}
            role="status"
            data-testid="job-advert-generator-status-text"
          >
            {this.announcement()}
          </p>

          <div
            class="generator__advert"
            tabindex={0}
            aria-busy={this.status === 'writing' ? 'true' : 'false'}
            data-testid="job-advert-generator-advert-region"
            innerHTML={this.advertHtml}
          ></div>

          <div class="generator__actions">
            <button
              type="button"
              class="generator__button"
              data-testid="job-advert-generator-close-button"
              onClick={() => this.dialog?.close()}
            >
              {ADVERT_TEXT.close}
            </button>
            {this.status === 'problem' && this.problem && !LASTING_PROBLEMS.includes(this.problem) && (
              <button
                type="button"
                class="generator__button"
                data-testid="job-advert-generator-retry-button"
                onClick={() => void this.startWriting()}
              >
                {ADVERT_TEXT.retry}
              </button>
            )}
            {this.status === 'done' && (
              <button
                type="button"
                class="generator__button"
                data-testid="job-advert-generator-write-again-button"
                onClick={() => void this.startWriting(true)}
              >
                {ADVERT_TEXT.writeAgain}
              </button>
            )}
            <button
              type="button"
              class="generator__button generator__button--primary"
              data-testid="job-advert-generator-insert-button"
              disabled={this.status !== 'done'}
              onClick={() => this.insertAdvert()}
            >
              {ADVERT_TEXT.insert}
            </button>
          </div>
        </dialog>
      </div>
      </Host>
    );
  }
}
