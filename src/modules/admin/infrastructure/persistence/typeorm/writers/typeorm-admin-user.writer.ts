import { Inject, Injectable } from '@nestjs/common';
import type { SystemRole } from 'src/modules/identity/domain/enums/system-role.enum';
import {
  ADMIN_CHANGE_NOTIFIER,
  type AdminChangeNotifier,
} from 'src/shared/application/ports/realtime-publisher.port';
import { DataSource, EntityManager } from 'typeorm';
import type {
  AdminUserWriter,
  InviteAdminUserInput,
  InviteAdminUserResult,
  RenewAdminInvitationInput,
  RenewAdminInvitationResult,
  UpdateAdminUserRoleInput,
  UpdateAdminUserRoleResult,
  UpdateAdminUserStatusInput,
  UpdateAdminUserStatusResult,
} from '../../../../application/ports/admin-user-writer.port';
import { insertAdminAction } from './typeorm-admin-action.recorder';

const UNIQUE_VIOLATION = '23505';

interface InvitedUserRow {
  id: string;
  email: string;
  username: string;
  systemRole: SystemRole;
}

interface PendingInvitationRow extends InvitedUserRow {
  isPending: boolean;
}

interface LockedUserRow {
  isActive: boolean;
  systemRole: SystemRole;
}

@Injectable()
export class TypeOrmAdminUserWriter implements AdminUserWriter {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(ADMIN_CHANGE_NOTIFIER)
    private readonly adminChanges: AdminChangeNotifier,
  ) {}

  async updateUserStatus(
    input: UpdateAdminUserStatusInput,
  ): Promise<UpdateAdminUserStatusResult | null> {
    return this.dataSource.transaction(async (manager) => {
      const previous = await this.lockUser(manager, input.userId);

      if (!previous) {
        return null;
      }

      const [rows] = await manager.query<
        [UpdateAdminUserStatusResult[], number]
      >(
        `
          UPDATE users
          SET
            is_active = $1,
            updated_at = CURRENT_TIMESTAMP
          WHERE id = $2
          RETURNING
            id,
            is_active AS "isActive",
            updated_at AS "updatedAt"
        `,
        [input.isActive, input.userId],
      );

      const row = rows[0];

      await insertAdminAction(manager, {
        actor: input.actor,
        action: 'USER_STATUS_CHANGED',
        targetType: 'USER',
        targetId: row.id,
        changes: { isActive: { from: previous.isActive, to: row.isActive } },
      });

      this.notifyChanged();
      return {
        id: row.id,
        isActive: row.isActive,
        updatedAt: new Date(row.updatedAt),
      };
    });
  }

  async updateUserRole(
    input: UpdateAdminUserRoleInput,
  ): Promise<UpdateAdminUserRoleResult | null> {
    return this.dataSource.transaction(async (manager) => {
      const previous = await this.lockUser(manager, input.userId);

      if (!previous) {
        return null;
      }

      const [rows] = await manager.query<[UpdateAdminUserRoleResult[], number]>(
        `
          UPDATE users
          SET
            system_role = $1,
            updated_at = CURRENT_TIMESTAMP
          WHERE id = $2
          RETURNING
            id,
            system_role AS "systemRole",
            updated_at AS "updatedAt"
        `,
        [input.systemRole, input.userId],
      );

      const row = rows[0];

      await insertAdminAction(manager, {
        actor: input.actor,
        action: 'USER_ROLE_CHANGED',
        targetType: 'USER',
        targetId: row.id,
        changes: {
          systemRole: { from: previous.systemRole, to: row.systemRole },
        },
      });

      this.notifyChanged();
      return {
        id: row.id,
        systemRole: row.systemRole,
        updatedAt: new Date(row.updatedAt),
      };
    });
  }

  async inviteAdmin(
    input: InviteAdminUserInput,
  ): Promise<InviteAdminUserResult> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        if (await this.emailExists(manager, input.email)) {
          return { status: 'EMAIL_TAKEN' } as const;
        }

        const username = await this.freeUsername(manager, input.username);
        const [user] = await manager.query<InvitedUserRow[]>(
          `
            INSERT INTO users (
              email,
              username,
              is_active,
              is_email_verified,
              email_verification_token,
              email_verification_expires,
              system_role
            )
            VALUES ($1, $2, true, false, $3, $4, $5)
            RETURNING
              id,
              email,
              username,
              system_role AS "systemRole"
          `,
          [
            input.email,
            username,
            input.activationTokenHash,
            input.activationExpiresAt,
            input.systemRole,
          ],
        );

        await manager.query(`INSERT INTO user_profiles (user_id) VALUES ($1)`, [
          user.id,
        ]);

        await insertAdminAction(manager, {
          actor: input.actor,
          action: 'ADMIN_INVITED',
          targetType: 'USER',
          targetId: user.id,
          changes: { email: user.email, systemRole: user.systemRole },
        });

        this.notifyChanged();
        return {
          status: 'INVITED',
          user: { ...user, activationExpiresAt: input.activationExpiresAt },
        } as const;
      });
    } catch (error) {
      if (
        (error as { code?: string }).code === UNIQUE_VIOLATION &&
        (await this.emailExists(this.dataSource.manager, input.email))
      ) {
        return { status: 'EMAIL_TAKEN' };
      }
      throw error;
    }
  }

  async renewAdminInvitation(
    input: RenewAdminInvitationInput,
  ): Promise<RenewAdminInvitationResult> {
    return this.dataSource.transaction(async (manager) => {
      const [current] = await manager.query<PendingInvitationRow[]>(
        `
          SELECT
            id,
            email,
            username,
            system_role AS "systemRole",
            (
              password_hash IS NULL
              AND google_id IS NULL
              AND is_email_verified = false
              AND system_role <> 'USER'
            ) AS "isPending"
          FROM users
          WHERE id = $1
            AND deleted_at IS NULL
          FOR UPDATE
        `,
        [input.userId],
      );

      if (!current) {
        return { status: 'NOT_FOUND' } as const;
      }

      if (!current.isPending) {
        return { status: 'NOT_PENDING' } as const;
      }

      await manager.query(
        `
          UPDATE users
          SET
            email_verification_token = $1,
            email_verification_expires = $2,
            updated_at = CURRENT_TIMESTAMP
          WHERE id = $3
        `,
        [input.activationTokenHash, input.activationExpiresAt, current.id],
      );

      await insertAdminAction(manager, {
        actor: input.actor,
        action: 'ADMIN_INVITATION_RESENT',
        targetType: 'USER',
        targetId: current.id,
        changes: {},
      });

      return {
        status: 'RENEWED',
        user: {
          id: current.id,
          email: current.email,
          username: current.username,
          systemRole: current.systemRole,
          activationExpiresAt: input.activationExpiresAt,
        },
      } as const;
    });
  }

  private async emailExists(
    manager: EntityManager,
    email: string,
  ): Promise<boolean> {
    const rows = await manager.query<unknown[]>(
      `SELECT 1 FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
      [email],
    );
    return rows.length > 0;
  }

  private async freeUsername(
    manager: EntityManager,
    base: string,
  ): Promise<string> {
    const rows = await manager.query<{ username: string }[]>(
      `SELECT username FROM users WHERE username = $1 OR username LIKE $2`,
      [base, `${base}-%`],
    );
    const taken = new Set(rows.map((row) => row.username));
    let candidate = base;
    for (let suffix = 2; taken.has(candidate); suffix += 1) {
      candidate = `${base}-${suffix}`;
    }
    return candidate;
  }

  private notifyChanged(): void {
    this.adminChanges.notify('users');
    this.adminChanges.notify('security');
  }

  private async lockUser(
    manager: EntityManager,
    userId: string,
  ): Promise<LockedUserRow | null> {
    const rows = await manager.query<LockedUserRow[]>(
      `
        SELECT
          is_active AS "isActive",
          system_role AS "systemRole"
        FROM users
        WHERE id = $1
          AND deleted_at IS NULL
        FOR UPDATE
      `,
      [userId],
    );

    return rows[0] ?? null;
  }
}
