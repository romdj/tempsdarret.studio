# Running the platform online

One machine with Docker runs everything: `docker-compose.yml` with
`docker-compose.prod.yml` on top. Only the website answers from outside, on
ports 80 and 443.

## What the machine needs

- Linux with Docker Engine and Docker Compose 2.24 or newer, always on. Windows
  is possible, with limits: see [Prepare the machine](#prepare-the-machine).
- Memory: 8 GB is comfortable.
- System disk: an SSD with 50 GB free, for Docker and the database.
- Disk for the photos: twice the size of what you keep online, because a
  client's ZIP is as large as the photos in it and stays for 7 days.
- Another disk for the backups, at least the size of the photos.

## Prepare the machine

### Linux on its own drive

The simplest to keep running. Windows can stay on its own drive.

1. Install Ubuntu Server LTS on a separate SSD. Unplug the other drives while
   you do, so that the installer cannot touch them.
2. Install Docker Engine from
   [Docker's own packages](https://docs.docker.com/engine/install/ubuntu/), not the snap.
3. Format the photo disk and the backup disk as ext4. **This erases them:** copy
   what they hold somewhere else first. Linux can read Windows (NTFS) disks, but
   the services need Linux file permissions, so do not keep the photos on one.
4. Add both to `/etc/fstab`, by the identifier `sudo blkid` shows:

   ```
   UUID=<photo disk>  /mnt/photos  ext4  defaults,nofail,x-systemd.before=docker.service  0 2
   UUID=<backup disk> /mnt/backup  ext4  defaults,nofail,x-systemd.before=docker.service  0 2
   ```

   Docker then waits for the disks, and the machine still starts when one is missing.
5. In the BIOS, let the machine turn on again when power returns ("Restore AC
   Power Loss" on many boards).

### Windows

Possible with Docker Engine inside WSL2, but not recommended and not tried:
WSL needs a startup task to run without a signed-in user, Windows Update restarts
the machine, and on Windows 10 all visitors arrive under one address and share
the same rate limits.

## Install

1. Clone the repository and go into it.
2. Create the settings, readable by you only:

   ```bash
   cp infrastructure/production/env.example .env && chmod 600 .env
   ```

   Fill it in. Compose refuses to start and names the setting when a required one is missing.
3. Create one folder on the photo disk and one on the backup disk, for example
   `/mnt/photos/tempsdarret` and `/mnt/backup/tempsdarret`, and put them in
   `PHOTOS_DIR` and `BACKUP_DIR`. Use a folder inside the disk, not the disk
   itself: if the disk is unplugged, the folder is gone and the start fails
   loudly instead of filling the system disk.
4. Copy `BACKUP_PASSWORD` to a password manager.
5. Point the domain at the home address (an A record), and forward ports 80 and
   443 (TCP) from the router to the machine. If the home address changes from
   time to time, the router's dynamic DNS has to keep the record up to date.
   Leave out the IPv6 (AAAA) record: Docker would show all IPv6 visitors as one,
   and they would share one rate limit.
6. Verify the domain in Resend, so that emails arrive.
7. Start everything:

   ```bash
   docker compose up -d --build --wait
   ```

   The HTTPS certificate arrives by itself within a minute, once step 5 works.
8. Make a first backup, then see that it is there:

   ```bash
   docker compose exec backup backup.sh
   docker compose exec backup restic snapshots
   ```

Before the domain points here, `SITE_ADDRESS=localhost` and
`APP_BASE_URL=https://localhost` give a rehearsal on the machine itself. The
browser then warns about the certificate, which is expected.

## Alerts

Create two checks on [healthchecks.io](https://healthchecks.io):

| Setting | Period | Grace |
| --- | --- | --- |
| `WATCH_PING_URL` | 1 minute | 5 minutes |
| `BACKUP_PING_URL` | 1 day | 3 hours |

The machine reports that all is well, and the alarm goes off when it stops
doing so. That also covers a power cut or a lost connection. A service that
does not answer two minutes in a row, or too little disk space, is reported at
once, with the reason in the message.

## Update

```bash
git pull && docker compose up -d --build --wait
```

## Restore

This replaces the database and all photos with the backup.

```bash
docker compose exec backup restic snapshots   # choose one, or use the latest
docker compose stop web frontend kong user-service invitation-service \
  portfolio-service shoot-service file-service notification-service
docker compose run --rm restore               # or: restore restore.sh <snapshot>
docker compose up -d --wait
```

It needs free space for a second copy of the photos while it runs. On a new
machine, install as above with the same `BACKUP_PASSWORD` and backup disk, then
run the same commands. ZIPs are not in the backup: a client asks for a new one.

## When something is wrong

```bash
docker compose ps                       # which service is not healthy
docker compose logs --tail 100 <name>   # why
docker compose restart <name>
```

If `up` stops on "bind source path does not exist", the backup disk is not
plugged in. "failed to mount local volume" means the same for the photo disk.
