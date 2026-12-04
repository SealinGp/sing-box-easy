import { apiService, type ApiService } from '../../shared/runtime/http'
import type { BasicResponse } from '../../shared/runtime/envelope'
import type { ReleaseList, UpdateTask, VersionStatus } from './version'

/**
 * App version + self-update API.
 *
 * `startUpdate` replaces the binary and frontend bundle on disk and then
 * restarts the process, so the server becomes briefly unreachable. Callers are
 * expected to poll `getTask` until it reports `completed`/`restarting` and then
 * wait for the server to come back before reloading.
 */
export class VersionService {
  private api: ApiService

  constructor(api: ApiService) {
    this.api = api
  }

  /** Current version vs. the newest published release. */
  async getStatus(refresh = false): Promise<VersionStatus> {
    const response = await this.api.get<BasicResponse<VersionStatus>>(
      `/version${refresh ? '?refresh=true' : ''}`,
    )
    return response.data.data
  }

  /** Published releases, newest first, for the version picker. */
  async listReleases(refresh = false): Promise<ReleaseList> {
    const response = await this.api.get<BasicResponse<ReleaseList>>(
      `/version/releases${refresh ? '?refresh=true' : ''}`,
    )
    return response.data.data
  }

  /** Start an update. Omit `version` to install the latest release. */
  async startUpdate(version?: string): Promise<UpdateTask> {
    const response = await this.api.post<BasicResponse<UpdateTask>>('/version/update', {
      version: version ?? '',
    })
    return response.data.data
  }

  /**
   * Download and verify the .ipk matching this install's opkg architecture,
   * without installing it. Omit `version` for the latest release.
   *
   * Returns a task like `startUpdate` does — poll it with `getTask`. Unlike an
   * update the server never restarts; the finished task carries a `plan` with
   * the command to run by hand.
   */
  async preparePackage(version?: string): Promise<UpdateTask> {
    const response = await this.api.post<BasicResponse<UpdateTask>>('/version/prepare-package', {
      version: version ?? '',
    })
    return response.data.data
  }

  /**
   * Install the package a finished prepare task downloaded. Takes that task's
   * ID, not a path: the server installs only what it fetched and verified.
   *
   * The panel is restarted by the install, so the returned task is already
   * `restarting`; the outcome shows up in `getStatus()` as
   * `last_package_install`.
   */
  async installPackage(taskId: string): Promise<UpdateTask> {
    const response = await this.api.post<BasicResponse<UpdateTask>>('/version/install-package', {
      task_id: taskId,
    })
    return response.data.data
  }

  /** Poll a running update. */
  async getTask(taskId: string): Promise<UpdateTask> {
    const response = await this.api.get<BasicResponse<UpdateTask>>(`/version/task/${taskId}`)
    return response.data.data
  }
}

export const versionService = new VersionService(apiService)
