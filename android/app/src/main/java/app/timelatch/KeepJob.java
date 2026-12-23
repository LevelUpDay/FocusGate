package app.timelatch;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;

/** Har 15 daqiqada: tizim xizmatni to'xtatib qo'ygan bo'lsa qayta yoqadi va hisobni serverga yuboradi. */
public final class KeepJob extends JobService {
    static void plan(Context c) {
        JobScheduler s = (JobScheduler) c.getSystemService(JOB_SCHEDULER_SERVICE);
        if (s.getPendingJob(1) == null) s.schedule(new JobInfo.Builder(1, new ComponentName(c, KeepJob.class)).setPeriodic(15 * 60000L).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).build());
    }
    @Override public boolean onStartJob(JobParameters p) {
        Watch.start(this);
        new Thread(() -> { Watch.sync(this); jobFinished(p, false); }).start();
        return true;
    }
    @Override public boolean onStopJob(JobParameters p) { return false; }
}
