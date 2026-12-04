package ai.medimate.app

import android.app.Application
import android.util.Log

class MediMateApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        Log.i("MediMateApp", "MediMate Healthcare Application initialized.")
    }
}

