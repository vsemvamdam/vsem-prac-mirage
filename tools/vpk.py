"""Source 2 VPK v2 packing and validation for the VSEM add-on."""
import hashlib, json, struct, zlib
from collections import defaultdict

MAGIC = 0x55aa1234
ONE_MIB = 1024 * 1024
SOURCES = {
    "scripts/vsem_prac.js": "scripts/vsem_prac.vjs_c",
    "panorama/styles/custom_game/vsem_prac.css": "panorama/styles/custom_game/vsem_prac.vcss_c",
    "panorama/layout/custom_game/vsem_prac.xml": "panorama/layout/custom_game/vsem_prac.vxml_c",
}


def digest(data):
    return hashlib.sha256(data).hexdigest()

def vpk_entries(index, chunks):
    magic, version, tree_size = struct.unpack_from("<3I", index)
    if magic != 0x55AA1234 or version != 2:
        raise ValueError("Expected a Source 2 VPK version 2.")
    cursor = 28
    end = cursor + tree_size
    def word():
        nonlocal cursor
        stop = index.index(b"\0", cursor, end)
        value = index[cursor:stop].decode("utf8")
        cursor = stop + 1
        return value
    entries = {}
    referenced = set()
    while extension := word():
        while folder := word():
            while name := word():
                crc, preload, archive, offset, length, marker = struct.unpack_from("<IHHIIH", index, cursor)
                cursor += 18
                head = index[cursor:cursor + preload]
                cursor += preload
                if marker != 0xffff:
                    raise ValueError("Bad VPK directory terminator.")
                if archive == 0x7fff:
                    tail = index[end + offset:end + offset + length]
                else:
                    referenced.add(archive)
                    tail = chunks[archive][offset:offset + length]
                data = head + tail
                if len(tail) != length or zlib.crc32(data) != crc:
                    raise ValueError(f"Bad VPK resource CRC/size at {folder}/{name}.{extension}.")
                entries[(folder + "/" if folder != " " else "") + name + "." + extension] = data
    if cursor != end or referenced != chunks.keys():
        raise ValueError("Unexpected archive index or chunk set.")
    return entries

def validate_vpk(index, chunks):
    """Check version 2 section sizes, directory/file checksums and every recorded MD5 block."""
    magic, version, tree_size, inline_size, blocks_size, hashes_size, signature_size = struct.unpack_from("<7I", index)
    if (magic != MAGIC or version != 2 or hashes_size != 48 or blocks_size % 28
            or 28 + tree_size + inline_size + blocks_size + hashes_size + signature_size != len(index)):
        raise ValueError("Invalid VPK v2 section boundaries.")
    tree_end = 28 + tree_size
    block_start = tree_end + inline_size
    hash_start = block_start + blocks_size
    directory = index[28:tree_end]
    blocks = index[block_start:hash_start]
    md5 = lambda b: hashlib.md5(b).digest()
    if (index[hash_start:hash_start+32] != md5(directory) + md5(blocks)
            or index[hash_start+32:hash_start+48] != md5(index[:hash_start+32])):
        raise ValueError("Invalid VPK integrity table digests.")
    for archive, algorithm, offset, count, expected in struct.iter_unpack("<HHII16s", blocks):
        if algorithm == 0x8000 and archive == 0:
            archive, algorithm = 0x7fff, 0
        payload = index[tree_end:block_start] if archive == 0x7fff else chunks[archive]
        data = payload[offset:offset+count]
        # Modern resourcecompiler emits a BLAKE3 record for inline data. The
        # full-index MD5 above already covers those exact bytes end to end;
        # the resource CRCs below check every individual file.
        inline_blake3 = (algorithm == 1 and archive == 0x7fff)
        if len(data) != count or not (inline_blake3 or algorithm == 0 and md5(data) == expected):
            raise ValueError(f"Invalid VPK integrity record {archive}:{offset}+{count}.")
    return vpk_entries(index, chunks)

def pack_resources(entries, name, dest):
    """Emit a standard split, unsigned VPK v2 and its map-command index alias."""
    branches = defaultdict(lambda: defaultdict(list))
    payload = bytearray()
    for path, data in sorted(entries.items()):
        folder, _, filename = path.rpartition("/")
        stem, dot, extension = filename.rpartition(".")
        if not dot:
            stem, extension = filename, " "
        branches[extension][folder or " "].append((stem, len(payload), len(data), zlib.crc32(data)))
        payload.extend(data)
    tree = bytearray()
    def string(value):
        tree.extend(value.encode("utf8") + b"\0")
    for extension, folders in sorted(branches.items()):
        string(extension)
        for folder, files in sorted(folders.items()):
            string(folder)
            for stem, offset, length, crc in files:
                string(stem)
                tree.extend(struct.pack("<IHHIIH", crc, 0, 0, offset, length, 0xffff))
            tree.append(0)
        tree.append(0)
    tree.append(0)
    md5 = lambda b: hashlib.md5(b).digest()
    blocks = bytearray()
    for offset in range(0, len(payload), ONE_MIB):
        part = payload[offset:offset+ONE_MIB]
        blocks.extend(struct.pack("<III16s",0,offset,len(part),md5(part)))
    # Match the unsigned trailer used by the stock 1.1.3 Workshop directory.
    trailer = struct.pack("<5I",MAGIC,1,0,0,0)
    header = struct.pack("<7I",MAGIC,2,len(tree),0,len(blocks),48,len(trailer))
    index = header + tree + blocks + md5(tree) + md5(blocks)
    index += md5(index) + trailer
    if validate_vpk(index,{0:payload}) != entries:
        raise ValueError(f"Resource round-trip failed for {name}.")
    dest.mkdir(parents=True)
    files = {name+".vpk":index,name+"_dir.vpk":index,name+"_000.vpk":payload}
    for filename, data in files.items():
        (dest/filename).write_bytes(data)
    (dest/"sha256.json").write_text(json.dumps({k:digest(v) for k,v in files.items()},indent=2),"utf8")

def sdk_workspace(installed, temp):
    """Use read-only stock references and private writable content/game addon roots."""
    import _winapi
    if not (installed/"game/bin/win64/resourcecompiler.exe").is_file():
        raise ValueError("--sdk must contain game/bin/win64/resourcecompiler.exe (CS2 Workshop Tools).")
    sandbox = temp/"sdk"
    for name in ("game","content"):
        (sandbox/name/"csgo_addons").mkdir(parents=True)
    for name in ("game/bin","game/core","game/csgo","content/core","content/csgo"):
        src = (installed/name).resolve(strict=True)
        _winapi.CreateJunction(str(src),str(sandbox/name))
    return sandbox
