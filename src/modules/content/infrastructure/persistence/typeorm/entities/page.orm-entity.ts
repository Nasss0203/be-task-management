import { User } from 'src/modules/identity/identity.types';
import { WorkspaceOrmEntity } from 'src/modules/workspace/infrastructure/persistence/typeorm/entities/workspace.orm-entity';
import {
  Column,
  Check,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { PageBlockOrmEntity } from './page-block.orm-entity';
@Entity('pages')
@Index('IDX_PAGES_WORKSPACE_ID', ['workspace_id'])
@Index('IDX_PAGES_PARENT_PAGE_ID', ['parent_page_id'])
@Index('IDX_PAGES_DELETED_AT', ['deletedAt'])
@Index('uq_pages_public_subdomain', ['public_subdomain'], { unique: true })
@Check(
  'CHK_pages_locked_by_requires_locked_at',
  `"locked_by" IS NULL OR "locked_at" IS NOT NULL`,
)
@Check(
  'ck_pages_public_subdomain_root',
  `(parent_page_id IS NULL) = (public_subdomain IS NOT NULL)`,
)
@Index('UQ_PAGES_WORKSPACE_SLUG_ACTIVE', ['workspace_id', 'slug'], {
  unique: true,
  where: '"deleted_at" IS NULL',
})
export class PageOrmEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  workspace_id: string;

  @ManyToOne(() => WorkspaceOrmEntity, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'workspace_id' })
  workspace: WorkspaceOrmEntity;

  @Column({ length: 255 })
  title: string;

  @Column({
    length: 255,
    nullable: true,
    type: 'varchar',
  })
  slug: string | null;

  @Column({
    length: 255,
    nullable: true,
    type: 'varchar',
  })
  icon: string | null;

  @Column({
    name: 'cover_url',
    nullable: true,
    type: 'text',
  })
  cover_url: string | null;

  @Column({
    name: 'teamspace_id',
    type: 'uuid',
    nullable: true,
  })
  teamspace_id: string | null;

  @Column({
    name: 'parent_page_id',
    type: 'uuid',
    nullable: true,
  })
  parent_page_id: string | null;

  @Column({
    name: 'public_subdomain',
    type: 'varchar',
    length: 63,
    nullable: true,
  })
  public_subdomain: string | null;

  @ManyToOne(() => PageOrmEntity, (page) => page.children, {
    nullable: true,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'parent_page_id' })
  parent: PageOrmEntity | null;

  @OneToMany(() => PageOrmEntity, (page) => page.parent)
  children: PageOrmEntity[];

  @Column('uuid', { name: 'created_by' })
  created_by: string;

  @ManyToOne(() => User, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'created_by' })
  creator: User;

  @OneToMany(() => PageBlockOrmEntity, (block) => block.page)
  blocks: PageBlockOrmEntity[];

  @CreateDateColumn({
    name: 'created_at',
    type: 'timestamp',
  })
  createdAt: Date;

  @UpdateDateColumn({
    name: 'updated_at',
    type: 'timestamp',
  })
  updatedAt: Date;

  @DeleteDateColumn({
    name: 'deleted_at',
    type: 'timestamp',
    nullable: true,
  })
  deletedAt: Date | null;

  @Column({
    name: 'deleted_by',
    type: 'uuid',
    nullable: true,
  })
  deletedBy: string | null;

  @Column({
    name: 'locked_at',
    type: 'timestamp',
    nullable: true,
  })
  lockedAt: Date | null;

  @Column({
    name: 'locked_by',
    type: 'uuid',
    nullable: true,
  })
  lockedBy: string | null;

  @ManyToOne(() => User, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'locked_by' })
  locker: User | null;
}
