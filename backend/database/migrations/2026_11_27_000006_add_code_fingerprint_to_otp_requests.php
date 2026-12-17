<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Codes issued before this column existed keep a null fingerprint and are still checked against their hash.
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('otp_requests', function (Blueprint $table): void {
            $table->char('code_fingerprint', 64)->nullable()->index();
        });
    }

    public function down(): void
    {
        Schema::table('otp_requests', function (Blueprint $table): void {
            $table->dropIndex(['code_fingerprint']);
            $table->dropColumn('code_fingerprint');
        });
    }
};
