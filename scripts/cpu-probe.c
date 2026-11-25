/* Ontology Workbench contributors, Apache-2.0. No user input, no files/network. */
#include <stdio.h>
#include <cpuid.h>
int main(void) {
 unsigned a,b,c,d; int avx2=0;
 if (__get_cpuid(1,&a,&b,&c,&d) && (c & bit_OSXSAVE) && (c & bit_AVX) && (c & bit_FMA) && (c & bit_F16C)) {
  unsigned lo,hi; __asm__ volatile("xgetbv" : "=a"(lo),"=d"(hi):"c"(0));
  if ((lo & 6)==6 && __get_cpuid_count(7,0,&a,&b,&c,&d) && (b & bit_AVX2) && (b & bit_BMI2)) avx2=1;
 }
 puts(avx2?"avx2":"generic");return 0;
}
