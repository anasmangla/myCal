<?php
// Single calendar owner. Keep the private directory outside every web root.
declare(strict_types=1);
ini_set('display_errors', '0');
umask(0077);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: private, no-store, max-age=0, must-revalidate');
header('CDN-Cache-Control: no-store');
header('Cloudflare-CDN-Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'");
header('X-Robots-Tag: noindex');
function reply($data, int $status=200): void {
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    exit;
}
function reject(string $message, int $status=400): void { reply(['error'=>$message], $status); }
set_exception_handler(function(Throwable $e) { reject('Calendar storage is unavailable. Please retry.', 503); });
function readJSON(string $name, $default=null) {
    if (!is_file($name)) return $default;
    return json_decode(file_get_contents($name), false, 128, JSON_THROW_ON_ERROR);
}
function storeJSON(string $name, $data): void {
    $contents = json_encode($data, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    $temp = $name . '.' . bin2hex(random_bytes(10)) . '.tmp';
    if (file_put_contents($temp, $contents) !== strlen($contents) || !rename($temp, $name)) {
        @unlink($temp);
        reject('The server could not save. Keep this tab open and retry.', 503);
    }
}
function monthKey($month): bool {
    return is_string($month) && preg_match('/^[1-9][0-9]{3}-(0[1-9]|1[012])$/D', $month) === 1;
}
function newPassword($password, bool $initial): string {
    // Only the holder of the one-use provisioning code can choose an initial PIN.
    $pin = $initial && is_string($password) && preg_match('/^[0-9]{4}$/D', $password);
    if (!is_string($password) || (!$pin && strlen($password)<15) || strlen($password)>72 || strpos($password,"\0")!==false)
        reject('Use a passphrase of 15 to 72 bytes.');
    return password_hash($password, PASSWORD_BCRYPT, ['cost'=>12]);
}
function signIn($owner): void {
    if (!session_regenerate_id(true)) reject('Sign in failed.', 503);
    $_SESSION = ['epoch'=>$owner->epoch, 'until'=>time()+43200];
}
function validPassword($pass, $owner): bool {
    return is_string($pass) && strlen($pass)<=72 && strpos($pass,"\0")===false &&
        $owner && password_verify($pass, $owner->hash);
}
$dev = PHP_SAPI === 'cli-server' && in_array($_SERVER['REMOTE_ADDR'], ['127.0.0.1','::1'],true);
$origin = $dev ? 'http://'.$_SERVER['HTTP_HOST'] : 'https://anasonix.com';
if ($_SERVER['REQUEST_METHOD'] !== 'POST' || ($_SERVER['HTTP_ORIGIN']??'') !== $origin ||
    ($_SERVER['HTTP_X_MYCAL']??'') !== '1' ||
    strtolower(trim(explode(';',$_SERVER['CONTENT_TYPE']??'')[0])) !== 'application/json') {
    reject('Use the calendar to sign in.', 403);
}
if ((int)($_SERVER['CONTENT_LENGTH']??0)>12582912) reject('This save exceeds 12 MB. Reduce the image sizes.', 413);
$input = json_decode(file_get_contents('php://input'),false,128);
if (!is_object($input)) reject('The server did not receive a complete save.');
$action = $input->action??'';
$dir = $dev ? getenv('MYCAL_TEST_DIR') : dirname(__DIR__,3).'/.mycal-vault';
if (!$dir || !is_dir($dir) || !is_writable($dir)) reject('Private storage needs to be configured on Bluehost.',503);
$lock = fopen($dir.'/access.lock','c');
if (!$lock || !flock($lock,LOCK_EX)) reject('Storage is busy. Retry shortly.',503);
$account = $dir.'/owner.json';
$owner = readJSON($account);
$activation = $dir.'/activation.sha256';
if (!$owner && !is_file($activation)) reject('Setup has not been provisioned.',503);
ini_set('session.use_strict_mode','1');
ini_set('session.use_only_cookies','1');
ini_set('session.gc_maxlifetime','43200');
session_save_path($dir);
session_name($dev?'myCalTest':'__Secure-myCalOwner');
session_set_cookie_params(['path'=>$dev?'/':'/myCal/', 'httponly'=>true,'secure'=>!$dev,'samesite'=>'Strict','lifetime'=>0]);
session_cache_limiter('');
// A public status check never creates a session file.
$hasCookie = isset($_COOKIE[session_name()]);
if ($hasCookie && !session_start()) reject('Please try signing in again.',503);
$loggedIn = $owner && $hasCookie && ($_SESSION['until']??0)>time() &&
    hash_equals($owner->epoch, $_SESSION['epoch']??'');
if ($action==='status') reply(['setup'=>!$owner,'signedIn'=>$loggedIn]);
if ($action==='logout') {
    if ($hasCookie) {
        $_SESSION=[];
        session_destroy();
        setcookie(session_name(),'', ['expires'=>1, 'path'=>$dev?'/':'/myCal/','httponly'=>true,'secure'=>!$dev,'samesite'=>'Strict']);
    }
    reply(['ok'=>true]);
}
if (in_array($action,['activate','login','password','kit','recover'],true)) {
    if (in_array($action,['password','kit'],true) && !$loggedIn) reject('Sign in to manage this account.',401);
    if ($action==='activate' && $owner) reject('Already set up. Sign in instead.',409);
    $throttle = $dir.'/attempts.json';
    $ip = hash('sha256', $_SERVER['REMOTE_ADDR']);
    $attempts = array_values(array_filter(readJSON($throttle,[]),function($item){return $item->at>time()-900;}));
    $mine = array_filter($attempts,function($item)use($ip){return $item->ip===$ip;});
    if (count($mine)>=5 || count($attempts)>=10) reject('Too many attempts. Wait fifteen minutes and try again.',429);
    $name = is_string($input->username??null) ? trim($input->username) : '';
    $ok = $action==='activate'
        ? is_string($input->code??null) && hash_equals(trim(file_get_contents($activation)),hash('sha256',trim($input->code)))
        : validPassword($input->password??null,$owner) && (in_array($action,['password','kit'],true) ||
            ($name!=='' && hash_equals($owner->username??'', $name)));
    if ($action==='recover') {
        $code = is_string($input->code??null) ? strtoupper(str_replace(['-', ' '], '', trim($input->code))) : '';
        $match = false;
        foreach (($owner->recovery??[]) as $i=>$digest) {
            if (hash_equals($digest,hash('sha256',$code))) $match = $i;
        }
        $ok = $match!==false && $owner && hash_equals($owner->username,$name);
    }
    if (!$ok) {
        $attempts[] = ['ip'=>$ip, 'at'=>time()];
        storeJSON($throttle,$attempts);
        reject($action==='activate'?'Check the one-time setup code.':($action==='recover'?'Check the username and unused recovery code.':'Check the username and password.'),401);
    }
    if ($action==='activate' && !preg_match('/^[A-Za-z0-9._-]{3,48}$/D',$name))
        reject('Use 3 to 48 letters, digits, dots, hyphens or underscores for the username.');
    if ($action==='kit') {
        $codes=[]; $owner->recovery=[];
        for ($k=0;$k<8;$k++) {
            $raw=strtoupper(bin2hex(random_bytes(16)));
            $codes[]=implode('-',str_split($raw,8));
            $owner->recovery[]=hash('sha256',$raw);
        }
        storeJSON($account,$owner);
        reply(['codes'=>$codes]);
    }
    if ($action==='recover') {
        $owner->hash=newPassword($input->newPassword??null,false);
        $owner->epoch=bin2hex(random_bytes(24));
        array_splice($owner->recovery,$match,1);
        storeJSON($account,$owner);
        storeJSON($throttle,[]);
        reply(['ok'=>true]);
    }
    if (!$hasCookie && !session_start()) reject('Please enable cookies to sign in.',503);
    if ($action!=='login') {
        $owner = (object)['username'=>$action==='activate'?$name:$owner->username,'recovery'=>$owner->recovery??[],
            'hash'=>newPassword($input->newPassword??null,$action==='activate'),'epoch'=>bin2hex(random_bytes(24))];
        storeJSON($account,$owner);
        if ($action==='activate') @unlink($activation);
    }
    storeJSON($throttle,array_values(array_filter($attempts,function($item)use($ip){return $item->ip!==$ip;})));
    signIn($owner);
    reply(['ok'=>true]);
}
if (!$loggedIn) reject('Sign in to continue.',401);
session_write_close();
$index = $dir.'/months.json';
$book = readJSON($index,(object)['months'=>(object)[],'changes'=>0,'prefs'=>(object)[],'prefRev'=>0,'requests'=>[]]);
function record($key) {
    global $dir;
    $row = readJSON($dir.'/'.$key.'.json');
    if (!$row) reject('A saved month could not be opened. Try again.',503);
    return $row;
}
// Keep exported files in authenticated storage, separate from month revisions.
if (in_array($action,['fileStore','fileList','fileRead'],true)) {
    $month=$input->month??'';
    if (!monthKey($month)) reject('Invalid month.');
    $catalog=$dir.'/exports-'.$month.'.json';
    $files=readJSON($catalog,[]);
    if ($action==='fileList') reply(['files'=>array_values($files)]);
    $id=$input->fileId??'';
    if (!is_string($id) || !preg_match('/^[a-f0-9-]{36}$/D',$id)) reject('Invalid file reference.');
    $path=$dir.'/export-'.$month.'-'.$id;
    $found=null;
    foreach ($files as $entry) if ($entry->id===$id) $found=$entry;
    if ($action==='fileRead') {
        if (!$found || !is_file($path)) reject('File unavailable.',404);
        $offset=$input->offset??0;
        if (!is_int($offset)||$offset<0||$offset>=$found->size) reject('Invalid offset.');
        reply(['bytes'=>base64_encode(file_get_contents($path,false,null,$offset,1572864))]);
    }
    if ($found) reply(['ok'=>true]);
    $meta=$input->meta??null;
    $bytes=is_string($input->bytes??null)?base64_decode($input->bytes,true):false;
    $offset=$input->offset??null;
    $size=$meta->size??0;
    if (!is_object($meta)||strlen(json_encode($meta))>1000000||
        !is_int($size)||$size<1||$size>67108864||!is_int($offset)||$offset<0||
        !$bytes||strlen($bytes)>1572864||$offset+strlen($bytes)>$size||
        !is_string($meta->file??null)||!preg_match('/^Buffalo-'.preg_quote($month,'/').'-r[0-9]+[a-zA-Z0-9_-]*[.](pdf|png|zip)$/D',$meta->file,$matches))
        reject('Invalid export file.');
    $temp=$path.'.part';
    if ($offset===0) {
        $magic=['pdf'=>'%PDF-','png'=>"\x89PNG",'zip'=>"PK\x03\x04"];
        if (strpos($bytes,$magic[$matches[1]])!==0) reject('Invalid export type.');
    } elseif (!is_file($temp)||filesize($temp)!==$offset) reject('Upload interrupted. Retry the export.',409);
    if(file_put_contents($temp,$bytes,$offset===0?0:FILE_APPEND)!==strlen($bytes))reject('Could not store the export.',503);
    if ($offset+strlen($bytes)===$size){
        if(!rename($temp,$path))reject('Could not finish the export.',503);
        $meta->id=$id;
        $meta->created=gmdate('c');
        array_unshift($files,$meta);
        storeJSON($catalog,$files);
    }
    reply(['ok'=>true]);
}
if ($action==='check') reply(['changes'=>$book->changes]);
if ($action==='open') {
    $summary = ['username'=>$owner->username,'changes'=>$book->changes,'prefs'=>$book->prefs,'prefRev'=>$book->prefRev,'months'=>(object)[]];
    foreach ($book->months as $key=>$versions) {
        if (($input->known->$key??'')===$versions[0]) continue;
        $summary['months']->$key = ['revision'=>$versions[0],'doc'=>record($versions[0])->snapshot];
    }
    reply($summary);
}
if ($action==='history' && monthKey($input->month??null)) {
    $rows=[];
    foreach ($book->months->{$input->month}??[] as $ref) $rows[]=record($ref);
    reply(['rows'=>$rows]);
}
if ($action!=='save' || !is_string($input->id??null) || !preg_match('/^[a-f0-9-]{36}$/D',$input->id)) reject('Invalid save request.');
foreach ($book->requests as $request) if ($request->id===$input->id) reply($request);
if (!is_array($input->docs??null) || count($input->docs)>600) reject('Invalid month list.');
$staged = [];
foreach ($input->docs as $entry) {
    $doc = $entry->doc??null;
    $key = $doc->month??'';
    if (!monthKey($key) || isset($staged[$key]) || !is_array($doc->events??null) || !is_object($doc->cells??null)
        || !is_string($doc->docId??null) || !is_string($doc->title??null) || !is_object($doc->settings??null)
        || !is_object($doc->attachments??null) || !is_string($doc->updatedAt??null)) reject('Invalid calendar month.');
    if (($book->months->$key[0]??'')!==($entry->base??null))
        reply(['error'=>'A newer version is saved on another device.','month'=>$key],409);
    if (isset($book->months->$key[0])) {
        $previous = record($book->months->$key[0])->snapshot;
        if (!empty($previous->settings->approved)) {
            // Permit a release record or an explicit unlock. Ignore all other fields.
            if (($input->reason??'')==='share-edition' && is_object($doc->settings->shared??null)) {
                $previous->settings->shared=$doc->settings->shared;
            } elseif (in_array($input->reason??'',['save-correction','promote-correction'],true) && is_object($doc->correction??null)) {
                $draft=$doc->correction;
                if (($draft->month??null)!==$key || ($draft->docId??null)!==$previous->docId || !is_array($draft->events??null) ||
                    !is_object($draft->settings??null) || !is_object($draft->cells??null) || !is_object($draft->attachments??null) ||
                    !is_string($draft->title??null) || !is_string($draft->updatedAt??null) || isset($draft->correction) ||
                    ($draft->workingOn??null)!==true || ($draft->settings->approved??null)!==false) reject('Invalid correction.');
                $previous->correction=$draft;
            } elseif (($input->reason??'')==='promote-correction' && is_object($previous->correction??null)) {
                $draft=$previous->correction;
                unset($draft->workingOn);
                $draft->settings->approved=true;
                if(isset($previous->settings->shared))$draft->settings->shared=$previous->settings->shared;
                $previous=$draft;
            } elseif (($input->reason??'')==='unlock-month' && ($doc->settings->approved??null)===false) {
                $previous->settings->approved=false;
            } else reply(['error'=>'Unlock the approved month first.','month'=>$key],409);
            $previous->updatedAt=$doc->updatedAt;
            $doc=$previous;
        }
    }
    $staged[$key] = $doc;
}
if (isset($input->prefs)) {
    if (($input->prefRev??null)!==$book->prefRev) reject('View preferences changed on another device.',409);
    if (!is_object($input->prefs) || strlen(json_encode($input->prefs, JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES))>1048576) reject('Invalid preferences.');
    $book->prefs=$input->prefs;
    $book->prefRev++;
}
$result = (object)['id'=>$input->id,'revisions'=>(object)[],'changes'=>++$book->changes,'prefRev'=>$book->prefRev];
$prune=[];
foreach ($staged as $key=>$doc) {
    $ref=bin2hex(random_bytes(18));
    storeJSON($dir.'/'.$ref.'.json',['snapshot'=>$doc,'reason'=>substr((string)($input->reason??'edit'),0,80),'updatedAt'=>$doc->updatedAt]);
    $versions=$book->months->$key??[];
    array_unshift($versions,$ref);
    if (count($versions)>10) $prune[]=array_pop($versions);
    $book->months->$key=$versions;
    $result->revisions->$key=$ref;
}
// Expose a multi-month edit only after every month was successfully written.
array_unshift($book->requests,$result);
$book->requests=array_slice($book->requests,0,40);
storeJSON($index,$book);
foreach ($prune as $old) @unlink($dir.'/'.$old.'.json');
reply($result);
